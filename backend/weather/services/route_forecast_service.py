"""Route-level 0-48h exploratory weather forecast and selected-time risk service."""

from datetime import datetime, timezone

from risk_engine.services.hotspot_service import identify_route_hotspots
from risk_engine.services.load_adjustment import resolve_load_profile
from risk_engine.services.risk_calculator import assess_checkpoint_risk
from weather.exceptions import InvalidCoordinatesError, WeatherError
from weather.services.confidence_service import (
    assess_checkpoint_confidence,
    assess_route_weather_confidence,
)
from weather.services.open_meteo_service import (
    fetch_hourly_forecasts_batch_with_errors,
    quantize_coordinate,
    validate_lat_lon,
)
from weather.services.weather_matching_service import extract_forecast_window

MAX_FORECAST_HORIZON_HOURS = 48


def _unavailable_slot_weather(reason):
    return {
        'available': False,
        'partial_data': False,
        'forecast_time': None,
        'match_offset_minutes': None,
        'within_48h_horizon': False,
        'unavailable_reason': reason,
        'missing_fields': [],
    }


def generate_route_forecast_window(
    route_id,
    checkpoints,
    horizon_hours=48,
    reference_datetime=None,
    load_profile=None,
    selected_hour_offset=0,
    selected_timestamp=None,
):
    """
    Retrieve 0..horizon_hours hourly forecasts for each route checkpoint and evaluate
    Phase 4 risk assessments per hour for exploratory slider visualization.
    """
    profile_info = resolve_load_profile(load_profile=load_profile)

    ref_dt = reference_datetime or datetime.now(timezone.utc)
    output_tz = ref_dt.tzinfo or timezone.utc
    clamped_horizon = max(1, min(MAX_FORECAST_HORIZON_HOURS, int(horizon_hours)))

    validated_checkpoints = []
    for idx, cp in enumerate(checkpoints, start=1):
        lat, lon = validate_lat_lon(cp.get('latitude'), cp.get('longitude'))
        validated_checkpoints.append(
            {
                'checkpoint_id': cp.get('checkpoint_id') or f'checkpoint_{idx}',
                'checkpoint_order': cp.get('checkpoint_order', idx),
                'latitude': lat,
                'longitude': lon,
                'distance_from_origin_miles': cp.get('distance_from_origin_miles'),
                'estimated_arrival_time': cp.get('estimated_arrival_time'),
            }
        )

    enriched_checkpoints = []
    upstream_errors = []
    hour_availability = {
        h: {'forecast_time': None, 'available_checkpoints': 0, 'unavailable_checkpoints': 0}
        for h in range(0, clamped_horizon + 1)
    }

    total_slots = 0
    available_slots = 0
    unavailable_slots = 0
    forecast_start_time = None
    forecast_end_time = None

    batch_result = fetch_hourly_forecasts_batch_with_errors(
        [(cp['latitude'], cp['longitude']) for cp in validated_checkpoints]
    )
    forecasts_map = batch_result['forecasts']
    errors_map = batch_result['errors']

    for cp in validated_checkpoints:
        try:
            qkey = quantize_coordinate(cp['latitude'], cp['longitude'])
            raw_payload = forecasts_map.get(qkey)
            if raw_payload is None:
                raise errors_map.get(qkey) or WeatherError()
            window = extract_forecast_window(
                raw_payload,
                reference_datetime=ref_dt,
                horizon_hours=clamped_horizon,
            )
        except InvalidCoordinatesError:
            raise
        except WeatherError as exc:
            upstream_errors.append(exc)
            window = {
                'available': False,
                'forecast_start_time': None,
                'forecast_end_time': None,
                'slots': [],
                'unavailable_reason': exc.message,
            }

        if window.get('available') and forecast_start_time is None:
            forecast_start_time = window['forecast_start_time']
            forecast_end_time = window['forecast_end_time']

        hourly_entries = []
        if window.get('available') and window.get('slots'):
            for slot in window['slots']:
                h = slot['hour_offset']
                weather = slot['weather']
                risk_assessment = assess_checkpoint_risk(weather, profile_info)
                slot_conf = assess_checkpoint_confidence(
                    {
                        **cp,
                        'estimated_arrival_time': slot['forecast_time'],
                        'weather': weather,
                    },
                    reference_time=ref_dt,
                )

                if hour_availability[h]['forecast_time'] is None:
                    hour_availability[h]['forecast_time'] = slot['forecast_time']

                total_slots += 1
                if weather.get('available'):
                    available_slots += 1
                    hour_availability[h]['available_checkpoints'] += 1
                else:
                    unavailable_slots += 1
                    hour_availability[h]['unavailable_checkpoints'] += 1

                hourly_entries.append(
                    {
                        'hour_offset': h,
                        'forecast_time': slot['forecast_time'],
                        'weather': weather,
                        'risk_assessment': risk_assessment,
                        'data_confidence': slot_conf,
                    }
                )
        else:
            reason = window.get('unavailable_reason') or 'Forecast data unavailable.'
            fallback_weather = _unavailable_slot_weather(reason)
            fallback_risk = assess_checkpoint_risk(fallback_weather, profile_info)
            fallback_conf = assess_checkpoint_confidence(
                {**cp, 'weather': fallback_weather},
                reference_time=ref_dt,
            )
            for h in range(0, clamped_horizon + 1):
                total_slots += 1
                unavailable_slots += 1
                hour_availability[h]['unavailable_checkpoints'] += 1
                hourly_entries.append(
                    {
                        'hour_offset': h,
                        'forecast_time': None,
                        'weather': dict(fallback_weather),
                        'risk_assessment': dict(fallback_risk),
                        'data_confidence': dict(fallback_conf),
                    }
                )

        enriched_checkpoints.append({**cp, 'hourly_forecasts': hourly_entries})

    if upstream_errors and len(upstream_errors) == len(validated_checkpoints):
        primary_err = upstream_errors[0]
        raise primary_err

    available_hours = []
    missing_hours = []
    for h in range(0, clamped_horizon + 1):
        info = hour_availability[h]
        available_hours.append(
            {
                'hour_offset': h,
                'forecast_time': info['forecast_time'],
                'available_checkpoints': info['available_checkpoints'],
                'unavailable_checkpoints': info['unavailable_checkpoints'],
            }
        )
        if info['available_checkpoints'] == 0:
            missing_hours.append(h)

    resolved_selected_hour = selected_hour_offset if selected_hour_offset is not None else 0
    if selected_timestamp is not None:
        target_utc = selected_timestamp.astimezone(timezone.utc)
        best_h = 0
        best_diff = None
        for item in available_hours:
            if not item['forecast_time']:
                continue
            slot_utc = datetime.fromisoformat(item['forecast_time']).astimezone(timezone.utc)
            diff = abs((slot_utc - target_utc).total_seconds())
            if best_diff is None or diff < best_diff:
                best_diff = diff
                best_h = item['hour_offset']
        resolved_selected_hour = best_h

    selected_forecast_time = available_hours[resolved_selected_hour]['forecast_time']

    hourly_intelligence = []
    for h in range(0, clamped_horizon + 1):
        slice_cps = []
        for cp in enriched_checkpoints:
            slot = cp['hourly_forecasts'][h]
            slice_cps.append(
                {
                    'checkpoint_id': cp['checkpoint_id'],
                    'checkpoint_order': cp['checkpoint_order'],
                    'latitude': cp['latitude'],
                    'longitude': cp['longitude'],
                    'distance_from_origin_miles': cp['distance_from_origin_miles'],
                    'estimated_arrival_time': slot.get('forecast_time') or cp.get('estimated_arrival_time'),
                    'weather': slot['weather'],
                    'risk_assessment': slot['risk_assessment'],
                }
            )
        hs_slice = identify_route_hotspots(
            route_id=route_id,
            checkpoints=slice_cps,
            require_coordinates=True,
        )
        conf_slice = assess_route_weather_confidence(
            route_id=route_id,
            checkpoints=slice_cps,
            reference_time=ref_dt,
            require_coordinates=True,
        )
        hourly_intelligence.append(
            {
                'hour_offset': h,
                'forecast_time': available_hours[h]['forecast_time'],
                'hotspots': hs_slice['hotspots'],
                'hotspot_summary': hs_slice['hotspot_summary'],
                'weather_confidence': conf_slice,
            }
        )

    return {
        'route_id': route_id,
        'load_profile': profile_info['profile_key'],
        'horizon_hours': clamped_horizon,
        'forecast_start_time': forecast_start_time
        or ref_dt.astimezone(output_tz).replace(minute=0, second=0, microsecond=0).isoformat(),
        'forecast_end_time': forecast_end_time,
        'selected_hour_offset': resolved_selected_hour,
        'selected_forecast_time': selected_forecast_time,
        'available_hours': available_hours,
        'hourly_intelligence': hourly_intelligence,
        'checkpoint_count': len(enriched_checkpoints),
        'checkpoints': enriched_checkpoints,
        'data_availability': {
            'total_slots': total_slots,
            'available_slots': available_slots,
            'unavailable_slots': unavailable_slots,
            'missing_hours': missing_hours,
        },
    }
