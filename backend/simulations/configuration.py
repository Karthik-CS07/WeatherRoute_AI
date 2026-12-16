"""Configurable weather override specifications and delay bounds for simulations."""

DEFAULT_DELAY_OFFSETS = (0, 1, 2, 4, 6)
MIN_DEPARTURE_DELAY_HOURS = 0
MAX_DEPARTURE_DELAY_HOURS = 48

WEATHER_OVERRIDE_SPECS = {
    'wind_speed': {
        'target': 'wind_speed_kmh',
        'min': 0.0,
        'max': 250.0,
        'unit': 'km/h',
        'label': 'Wind Speed',
    },
    'wind_speed_kmh': {
        'target': 'wind_speed_kmh',
        'min': 0.0,
        'max': 250.0,
        'unit': 'km/h',
        'label': 'Wind Speed',
    },
    'wind_gusts': {
        'target': 'wind_gusts_kmh',
        'min': 0.0,
        'max': 300.0,
        'unit': 'km/h',
        'label': 'Wind Gusts',
    },
    'wind_gusts_kmh': {
        'target': 'wind_gusts_kmh',
        'min': 0.0,
        'max': 300.0,
        'unit': 'km/h',
        'label': 'Wind Gusts',
    },
    'precipitation': {
        'target': 'precipitation_mm',
        'min': 0.0,
        'max': 200.0,
        'unit': 'mm/h',
        'label': 'Precipitation',
    },
    'precipitation_mm': {
        'target': 'precipitation_mm',
        'min': 0.0,
        'max': 200.0,
        'unit': 'mm/h',
        'label': 'Precipitation',
    },
    'rain': {
        'target': 'rain_mm',
        'min': 0.0,
        'max': 200.0,
        'unit': 'mm/h',
        'label': 'Rain',
    },
    'rain_mm': {
        'target': 'rain_mm',
        'min': 0.0,
        'max': 200.0,
        'unit': 'mm/h',
        'label': 'Rain',
    },
    'snowfall': {
        'target': 'snowfall_cm',
        'min': 0.0,
        'max': 100.0,
        'unit': 'cm/h',
        'label': 'Snowfall',
    },
    'snowfall_cm': {
        'target': 'snowfall_cm',
        'min': 0.0,
        'max': 100.0,
        'unit': 'cm/h',
        'label': 'Snowfall',
    },
    'visibility': {
        'target': 'visibility_m',
        'min': 0.0,
        'max': 100000.0,
        'unit': 'm',
        'label': 'Visibility',
    },
    'visibility_m': {
        'target': 'visibility_m',
        'min': 0.0,
        'max': 100000.0,
        'unit': 'm',
        'label': 'Visibility',
    },
    'temperature': {
        'target': 'temperature_c',
        'min': -60.0,
        'max': 60.0,
        'unit': '°C',
        'label': 'Temperature',
    },
    'temperature_c': {
        'target': 'temperature_c',
        'min': -60.0,
        'max': 60.0,
        'unit': '°C',
        'label': 'Temperature',
    },
}
