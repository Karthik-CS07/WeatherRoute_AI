"""Human-readable checkpoint risk explanation builder."""


def build_checkpoint_explanations(
    overall_score,
    risk_level,
    data_status,
    factors,
    excluded_factors,
    profile_info,
):
    """Build concise, factual checkpoint-level explanations from computed factor results."""
    explanations = []

    if data_status == 'UNAVAILABLE':
        explanations.append(
            'Weather data is unavailable for this checkpoint; risk is classified as UNKNOWN '
            'and is not assumed safe.'
        )
        return explanations

    profile_note = (
        f'{profile_info["label"]} (default profile)'
        if profile_info.get('is_default')
        else profile_info['label']
    )

    explanations.append(
        f'Overall checkpoint risk is {risk_level} ({overall_score}/100) using {profile_note}.'
    )

    for factor_name in ('wind', 'rain', 'snow', 'visibility'):
        factor = factors[factor_name]
        if factor['available'] and factor['score'] is not None and factor['score'] >= 25:
            explanations.append(factor['explanation'])

    if excluded_factors:
        explanations.append(
            f'Assessment is based on partial weather data; excluded unavailable factor(s): '
            f'{", ".join(excluded_factors)}.'
        )

    return explanations
