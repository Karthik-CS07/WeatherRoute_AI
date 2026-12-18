"""Weather forecast matching and 0-48h hourly window extraction."""

from datetime import datetime, timedelta, timezone

from weather.exceptions import MalformedWeatherResponseError
from weather.services.open_meteo_service import describe_weather_code

# Maximum allowed offset between checkpoint ETA and nearest hourly forecast slot.
MAX_MATCH_TOLERANCE_MINUTES = 60.0

FIELD_MAPPING = (
    ('temperature_2m', 'temperature_c'),
    ('relative_humidity_2m', 'humidity_percent'),
    ('wind_speed_10m', 'wind_speed_kmh'),
    ('wind_gusts_10m', 'wind_gusts_kmh'),
    ('precipitation', 'precipitation_mm'),
    ('rain', 'rain_mm'),
    ('snowfall', 'snowfall_cm'),
    ('weather_code', 'weather_code'),
    ('visibility', 'visibility_m'),
)

CORE_OUTPUT_FIELDS = (
    'temperature_c',
    'humidity_percent',
    'wind_speed_kmh',
    'wind_gusts_kmh',
    'precipitation_mm',
    'rain_mm',
    'snowfall_cm',
    'weather_code',
)


def _parse_open_meteo_utc_times(raw_times):
    parsed_times = []
    for raw_time in raw_times:
        if not isinstance(raw_time, str):
            raise MalformedWeatherResponseError('Open-Meteo hourly timestamp must be a string.')
        try:
            dt = datetime.fromisoformat(raw_time)
        except ValueError as exc:
            raise MalformedWeatherResponseError(
                f'Invalid hourly timestamp returned by Open-Meteo: {raw_time}'
            ) from exc
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        else:
            dt = dt.astimezone(timezone.utc)
        parsed_times.append(dt)
    return parsed_times


def _unavailable_weather(reason, available_range=None):
    payload = {
        'available': False,
        'partial_data': False,
        'forecast_time': None,
        'match_offset_minutes': None,
        'within_48h_horizon': False,
        'unavailable_reason': reason,
        'missing_fields': [],
    }
    if available_range is not None:
        payload['available_forecast_range'] = available_range
    return payload


def _build_weather_record_at_index(
    hourly,
    idx,
    slot_utc,
    output_tz,
    offset_minutes=0.0,
    within_48h=True,
    available_range=None,
    source_meta=None,
):
    weather_values = {}
    missing_fields = []

    for source_key, target_key in FIELD_MAPPING:
        series = hourly.get(source_key)
        value = None
        if isinstance(series, list) and idx < len(series):
            value = series[idx]

        if value is None:
            missing_fields.append(target_key)
        weather_values[target_key] = value

    if all(weather_values.get(field) is None for field in CORE_OUTPUT_FIELDS):
        return _unavailable_weather(
            'Open-Meteo returned no weather measurements for this forecast hour.',
            available_range=available_range,
        )

    weather_description = describe_weather_code(weather_values.get('weather_code'))
    record = {
        'available': True,
        'partial_data': len(missing_fields) > 0,
        'forecast_time': slot_utc.astimezone(output_tz).isoformat(),
        'match_offset_minutes': offset_minutes,
        'is_close_match': offset_minutes <= 60.0,
        'within_48h_horizon': within_48h,
        'missing_fields': missing_fields,
        **weather_values,
        'weather_description': weather_description,
    }
    if isinstance(source_meta, dict):
        if source_meta.get('data_source'):
            record['data_source'] = source_meta['data_source']
        if source_meta.get('fetched_at'):
            record['fetched_at'] = source_meta['fetched_at']
        if 'is_stale_fallback' in source_meta:
            record['is_stale_fallback'] = bool(source_meta['is_stale_fallback'])
        if source_meta.get('stale_reason'):
            record['stale_reason'] = source_meta['stale_reason']
    return record


def match_forecast_to_arrival(forecast_payload, arrival_datetime):
    """
    Match the closest Open-Meteo hourly forecast slot to a checkpoint's arrival datetime.

    Never substitutes out-of-range forecasts or invents missing weather values.
    """
    if not isinstance(forecast_payload, dict) or not isinstance(
        forecast_payload.get('hourly'), dict
    ):
        raise MalformedWeatherResponseError()

    hourly = forecast_payload['hourly']
    raw_times = hourly.get('time')
    if not isinstance(raw_times, list) or not raw_times:
        return _unavailable_weather('Open-Meteo returned an empty hourly forecast timeline.')

    forecast_times_utc = _parse_open_meteo_utc_times(raw_times)
    min_utc = forecast_times_utc[0]
    max_utc = forecast_times_utc[-1]

    user_tz = arrival_datetime.tzinfo or timezone.utc
    arrival_utc = arrival_datetime.astimezone(timezone.utc)

    available_range = {
        'start': min_utc.astimezone(user_tz).isoformat(),
        'end': max_utc.astimezone(user_tz).isoformat(),
    }

    buffer = timedelta(minutes=30)
    if arrival_utc < (min_utc - buffer) or arrival_utc > (max_utc + buffer):
        return _unavailable_weather(
            (
                f'Estimated arrival time ({arrival_datetime.isoformat()}) is outside the '
                f'available forecast horizon ({available_range["start"]} to {available_range["end"]}).'
            ),
            available_range=available_range,
        )

    best_idx = 0
    best_diff = abs((forecast_times_utc[0] - arrival_utc).total_seconds())
    for idx in range(1, len(forecast_times_utc)):
        diff = abs((forecast_times_utc[idx] - arrival_utc).total_seconds())
        if diff < best_diff:
            best_diff = diff
            best_idx = idx

    offset_minutes = round(best_diff / 60.0, 1)
    if offset_minutes > MAX_MATCH_TOLERANCE_MINUTES:
        return _unavailable_weather(
            (
                f'No hourly forecast slot is within {int(MAX_MATCH_TOLERANCE_MINUTES)} minutes '
                f'of estimated arrival time ({arrival_datetime.isoformat()}).'
            ),
            available_range=available_range,
        )

    matched_utc = forecast_times_utc[best_idx]
    within_48h = arrival_utc <= (min_utc + timedelta(hours=48))

    return _build_weather_record_at_index(
        hourly=hourly,
        idx=best_idx,
        slot_utc=matched_utc,
        output_tz=user_tz,
        offset_minutes=offset_minutes,
        within_48h=within_48h,
        available_range=available_range,
        source_meta=forecast_payload.get('weatherroute_meta'),
    )


def extract_forecast_window(
    forecast_payload,
    reference_datetime=None,
    horizon_hours=48,
):
    """
    Extract an hourly forecast window (0..horizon_hours) from an Open-Meteo payload.

    Preserves missing hours explicitly as unavailable without inventing values.
    """
    if not isinstance(forecast_payload, dict) or not isinstance(
        forecast_payload.get('hourly'), dict
    ):
        raise MalformedWeatherResponseError()

    hourly = forecast_payload['hourly']
    raw_times = hourly.get('time')
    if not isinstance(raw_times, list) or not raw_times:
        return {
            'available': False,
            'forecast_start_time': None,
            'forecast_end_time': None,
            'slots': [],
            'unavailable_reason': 'Open-Meteo returned an empty hourly forecast timeline.',
        }

    forecast_times_utc = _parse_open_meteo_utc_times(raw_times)
    min_utc = forecast_times_utc[0]
    max_utc = forecast_times_utc[-1]

    ref_dt = reference_datetime or datetime.now(timezone.utc)
    output_tz = ref_dt.tzinfo or timezone.utc
    ref_utc = ref_dt.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)

    # Anchor 0h to current hour if within timeline, otherwise clamp to forecast start.
    if ref_utc < min_utc:
        start_utc = min_utc
    elif ref_utc > max_utc:
        return {
            'available': False,
            'forecast_start_time': None,
            'forecast_end_time': None,
            'slots': [],
            'unavailable_reason': (
                f'Requested forecast start ({ref_dt.isoformat()}) is beyond available '
                f'Open-Meteo range ({min_utc.astimezone(output_tz).isoformat()} to '
                f'{max_utc.astimezone(output_tz).isoformat()}).'
            ),
        }
    else:
        start_utc = ref_utc

    time_index_map = {slot_dt: idx for idx, slot_dt in enumerate(forecast_times_utc)}
    available_range = {
        'start': min_utc.astimezone(output_tz).isoformat(),
        'end': max_utc.astimezone(output_tz).isoformat(),
    }

    slots = []
    for hour_offset in range(0, horizon_hours + 1):
        target_utc = start_utc + timedelta(hours=hour_offset)
        slot_idx = time_index_map.get(target_utc)

        if slot_idx is None:
            weather = _unavailable_weather(
                f'No hourly forecast available for +{hour_offset}h ({target_utc.astimezone(output_tz).isoformat()}).',
                available_range=available_range,
            )
        else:
            weather = _build_weather_record_at_index(
                hourly=hourly,
                idx=slot_idx,
                slot_utc=target_utc,
                output_tz=output_tz,
                offset_minutes=0.0,
                within_48h=hour_offset <= 48,
                available_range=available_range,
                source_meta=forecast_payload.get('weatherroute_meta'),
            )

        slots.append(
            {
                'hour_offset': hour_offset,
                'forecast_time': target_utc.astimezone(output_tz).isoformat(),
                'weather': weather,
            }
        )

    return {
        'available': True,
        'forecast_start_time': slots[0]['forecast_time'],
        'forecast_end_time': slots[-1]['forecast_time'],
        'slots': slots,
    }
