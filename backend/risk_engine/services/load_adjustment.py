"""Vehicle and cargo load-profile resolution and factor-specific adjustment logic."""

from risk_engine.configuration import DEFAULT_LOAD_PROFILE, clamp_score, get_risk_config
from risk_engine.exceptions import InvalidLoadProfileError


def resolve_load_profile(
    load_profile=None,
    vehicle_type=None,
    cargo_type=None,
    load_weight_lbs=None,
    high_profile_cargo=False,
    config=None,
):
    """
    Resolve and validate the load profile and optional vehicle/cargo modifiers.

    Defaults to STANDARD_TRUCK when load_profile is omitted.
    """
    cfg = config or get_risk_config()
    profiles = cfg['load_profiles']

    is_default = load_profile is None or (
        isinstance(load_profile, str) and not load_profile.strip()
    )
    profile_key = DEFAULT_LOAD_PROFILE if is_default else str(load_profile).strip().upper()

    if profile_key not in profiles:
        supported = ', '.join(profiles.keys())
        raise InvalidLoadProfileError(
            f'Unsupported load_profile "{load_profile}". Must be one of: {supported}.'
        )

    base = dict(profiles[profile_key])
    high_profile_flag = bool(high_profile_cargo) or profile_key == 'HIGH_PROFILE_CARGO'

    # Apply high-profile aerodynamic wind sensitivity if indicated alongside STANDARD_TRUCK.
    if high_profile_flag and profile_key == 'STANDARD_TRUCK':
        hp_cfg = profiles['HIGH_PROFILE_CARGO']
        base['wind_multiplier'] = hp_cfg['wind_multiplier']
        base['gust_multiplier'] = hp_cfg['gust_multiplier']

    return {
        'profile_key': profile_key,
        'label': base['label'],
        'description': base['description'],
        'is_default': is_default,
        'high_profile_cargo': high_profile_flag,
        'vehicle_type': vehicle_type.strip() if isinstance(vehicle_type, str) and vehicle_type.strip() else None,
        'cargo_type': cargo_type.strip() if isinstance(cargo_type, str) and cargo_type.strip() else None,
        'load_weight_lbs': load_weight_lbs,
        'multipliers': {
            'wind': base['wind_multiplier'],
            'gust': base['gust_multiplier'],
            'rain': base['rain_multiplier'],
            'snow': base['snow_multiplier'],
            'visibility': base['visibility_multiplier'],
        },
    }


def apply_load_adjustment(factor_name, base_score, profile_info):
    """
    Apply factor-specific load multiplier and return adjusted score + explanation note.

    Only adjusts factors where technically justified by the active profile.
    """
    if base_score is None:
        return None, None

    multipliers = profile_info['multipliers']
    multiplier = multipliers.get(factor_name, 1.0)
    adjusted = clamp_score(float(base_score) * multiplier)

    if multiplier == 1.0 or adjusted == clamp_score(base_score):
        return adjusted, None

    label = profile_info['label']
    if factor_name == 'wind':
        if multiplier > 1.0:
            note = (
                f'Score adjusted upward ({multiplier:.2f}x) for {label} due to higher '
                f'crosswind/aerodynamic exposure.'
            )
        else:
            note = (
                f'Score adjusted slightly downward ({multiplier:.2f}x) for {label} '
                f'relative to lighter trailer wind-blowover sensitivity.'
            )
    elif factor_name in ('rain', 'snow') and multiplier > 1.0:
        note = (
            f'Score adjusted upward ({multiplier:.2f}x) for {label} to reflect increased '
            f'stopping distance demand in wet/wintry conditions.'
        )
    else:
        note = f'Score adjusted ({multiplier:.2f}x) for {label}.'

    return adjusted, note
