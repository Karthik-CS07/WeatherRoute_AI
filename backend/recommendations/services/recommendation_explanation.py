"""Deterministic, factual explanation generator for ranked route recommendations."""


def _describe_weather_coverage(route):
    cov = route['weather_coverage_percentage']
    unknown_mi = route['exposure']['unknown_exposure_miles']
    return (
        f'{cov}% of route distance ({route["distance_miles"]} mi) has available '
        f'weather risk coverage ({unknown_mi} mi unknown).'
    )


def _describe_travel_time_tradeoff(route, all_routes):
    if len(all_routes) <= 1:
        return (
            f'Estimated travel duration is {route["duration_minutes"]} min '
            f'({route["distance_miles"]} mi); no alternative routes were available.'
        )

    fastest = min(all_routes, key=lambda r: r['duration_minutes'])
    diff = round(route['duration_minutes'] - fastest['duration_minutes'], 1)
    if diff <= 0:
        return (
            f'Fastest available corridor ({route["duration_minutes"]} min, '
            f'{route["distance_miles"]} mi).'
        )
    return (
        f'{route["duration_minutes"]} min estimated duration '
        f'(+{diff} min longer than {fastest["route_name"]}).'
    )


def build_route_explanations(route, rank, all_routes, preferred_route, thresholds):
    """
    Build explanation bullets and structured trade-offs from actual comparison metrics.
    """
    exp = route['exposure']
    severe_mi = exp['severe_exposure_miles']
    high_mi = exp['high_exposure_miles']
    mod_mi = exp['moderate_exposure_miles']
    unknown_mi = exp['unknown_exposure_miles']
    avg_score = route['average_risk_score']
    status = route['recommendation_status']

    explanations = []
    advantages = []
    limitations = []

    if status == 'NO_RECOMMENDATION':
        explanations.append(
            f'Insufficient weather data coverage ({route["weather_coverage_percentage"]}%, '
            f'{unknown_mi} mi unknown) prevents a reliable recommendation.'
        )
        limitations.append(
            f'Only {route["weather_coverage_percentage"]}% of route distance has available weather assessments.'
        )

    if len(all_routes) == 1:
        if status != 'NO_RECOMMENDATION':
            explanations.append(
                'Only one genuine driving route was returned; evaluated without fabricating alternatives.'
            )
        limitations.append('No alternative routes were available for corridor comparison.')
    elif rank == 1:
        other_routes = [r for r in all_routes if r['route_id'] != route['route_id']]
        max_other_severe = max(r['exposure']['severe_exposure_miles'] for r in other_routes)
        max_other_high = max(r['exposure']['high_exposure_miles'] for r in other_routes)
        max_other_unknown = max(r['exposure']['unknown_exposure_miles'] for r in other_routes)
        fastest_other = min(other_routes, key=lambda r: r['duration_minutes'])

        if severe_mi < max_other_severe:
            msg = (
                f'Lower severe-risk exposure ({severe_mi} mi) than alternative route(s) '
                f'(up to {max_other_severe} mi).'
            )
            explanations.append(msg)
            advantages.append(msg)
        elif high_mi < max_other_high:
            msg = (
                f'Lower high-risk exposure ({high_mi} mi) than alternative route(s) '
                f'(up to {max_other_high} mi).'
            )
            explanations.append(msg)
            advantages.append(msg)
        elif unknown_mi < max_other_unknown:
            msg = (
                f'Better weather coverage ({route["weather_coverage_percentage"]}%, '
                f'{unknown_mi} mi unknown) than alternative route(s).'
            )
            explanations.append(msg)
            advantages.append(msg)
        elif status != 'NO_RECOMMENDATION':
            msg = (
                f'Best combined weather-risk profile among {len(all_routes)} evaluated routes '
                f'(average score {avg_score}/100).'
            )
            explanations.append(msg)
            advantages.append(msg)

        if route['duration_minutes'] > fastest_other['duration_minutes']:
            diff_min = round(route['duration_minutes'] - fastest_other['duration_minutes'], 1)
            explanations.append(
                f'Trade-off: {diff_min} min longer estimated travel duration than {fastest_other["route_name"]}.'
            )
        elif route['duration_minutes'] <= fastest_other['duration_minutes'] and status != 'NO_RECOMMENDATION':
            advantages.append(
                f'Shortest or tied travel duration ({route["duration_minutes"]} min).'
            )
    else:
        # Non-selected route: explain specifically why it ranked below preferred_route.
        pref_exp = preferred_route['exposure']
        reasons = []

        if severe_mi > pref_exp['severe_exposure_miles']:
            diff = round(severe_mi - pref_exp['severe_exposure_miles'], 2)
            reasons.append(f'+{diff} mi more severe-risk exposure ({severe_mi} mi total)')
        if high_mi > pref_exp['high_exposure_miles']:
            diff = round(high_mi - pref_exp['high_exposure_miles'], 2)
            reasons.append(f'+{diff} mi more high-risk exposure ({high_mi} mi total)')
        if exp['overall_risk_exposure_index'] > pref_exp['overall_risk_exposure_index'] and not reasons:
            reasons.append(
                f'higher overall weather-risk exposure index ({exp["overall_risk_exposure_index"]} vs {pref_exp["overall_risk_exposure_index"]})'
            )
        if unknown_mi > pref_exp['unknown_exposure_miles']:
            reasons.append(f'more unknown-weather exposure ({unknown_mi} mi)')
        if (
            avg_score is not None
            and preferred_route['average_risk_score'] is not None
            and avg_score > preferred_route['average_risk_score']
        ):
            reasons.append(
                f'higher average risk score ({avg_score} vs {preferred_route["average_risk_score"]})'
            )
        if route['duration_minutes'] > preferred_route['duration_minutes']:
            diff_min = round(route['duration_minutes'] - preferred_route['duration_minutes'], 1)
            reasons.append(f'+{diff_min} min longer duration')
        elif route['duration_minutes'] < preferred_route['duration_minutes'] and (
            severe_mi > pref_exp['severe_exposure_miles']
            or high_mi > pref_exp['high_exposure_miles']
        ):
            diff_min = round(preferred_route['duration_minutes'] - route['duration_minutes'], 1)
            explanations.append(
                f'Shorter travel duration (-{diff_min} min), but carries greater elevated weather-risk exposure.'
            )

        if reasons:
            explanations.append(
                f'Ranked below {preferred_route["route_name"]} due to: {"; ".join(reasons)}.'
            )
        else:
            explanations.append(
                f'Effectively tied with {preferred_route["route_name"]} on primary risk metrics; ordered deterministically by route identifier.'
            )

    if severe_mi > thresholds['max_recommended_severe_exposure_miles']:
        msg = f'Contains {severe_mi} mi of severe-risk weather exposure requiring heightened caution.'
        if msg not in explanations:
            explanations.append(msg)
        limitations.append(msg)
    if high_mi > 0:
        msg = f'Includes {high_mi} mi of high-risk weather exposure.'
        if high_mi > thresholds['max_recommended_high_exposure_miles'] and msg not in explanations:
            explanations.append(msg)
        limitations.append(msg)
    if mod_mi > 0:
        limitations.append(f'Includes {mod_mi} mi of moderate-risk weather exposure.')
    if unknown_mi > 0 and status != 'NO_RECOMMENDATION':
        msg = f'Incomplete weather coverage across {unknown_mi} mi ({route["weather_coverage_percentage"]}% covered).'
        if msg not in explanations:
            explanations.append(msg)
        limitations.append(msg)

    return {
        'explanation': explanations,
        'trade_offs': {
            'advantages': advantages,
            'limitations': limitations,
            'weather_coverage': _describe_weather_coverage(route),
            'travel_time_comparison': _describe_travel_time_tradeoff(route, all_routes),
        },
    }
