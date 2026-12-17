export const APP_INFO = {
  name: 'WeatherRoute AI',
  tagline: 'Weather-Aware Truck Routing & Transportation Operations Platform',
  phase: 'Enterprise Edition',
};

export const LOAD_PROFILES = [
  {
    key: 'STANDARD_TRUCK',
    label: 'Standard Truck (Default)',
    description: 'Baseline commercial tractor-trailer with standard freight load.',
  },
  {
    key: 'EMPTY_OR_LIGHT_LOAD',
    label: 'Empty / Light Load',
    description: 'Lower mass increases crosswind and wind-gust instability exposure.',
  },
  {
    key: 'HEAVY_LOAD',
    label: 'Heavy Load',
    description: 'Higher mass increases wet/snow braking demand while reducing light-trailer wind blowover sensitivity.',
  },
  {
    key: 'HIGH_PROFILE_CARGO',
    label: 'High-Profile Cargo',
    description: 'Tall or high-surface-area trailer increases aerodynamic crosswind and gust exposure.',
  },
];

export const RISK_LEVEL_STYLES = {
  LOW: {
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    tile: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  },
  MODERATE: {
    badge: 'border-amber-200 bg-amber-50 text-amber-900',
    tile: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  HIGH: {
    badge: 'border-orange-200 bg-orange-50 text-orange-900',
    tile: 'border-orange-200 bg-orange-50 text-orange-900',
  },
  SEVERE: {
    badge: 'border-red-200 bg-red-50 text-red-900',
    tile: 'border-red-200 bg-red-50 text-red-900',
  },
  UNKNOWN: {
    badge: 'border-slate-300 bg-slate-100 text-slate-700',
    tile: 'border-slate-300 bg-slate-100 text-slate-800',
  },
};

export const RECOMMENDATION_STATUS_STYLES = {
  RECOMMENDED: {
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    panel: 'border-emerald-200 bg-emerald-50/60',
    label: 'Recommended',
  },
  CONDITIONAL: {
    badge: 'border-amber-200 bg-amber-50 text-amber-900',
    panel: 'border-amber-200 bg-amber-50/60',
    label: 'Conditional',
  },
  NO_RECOMMENDATION: {
    badge: 'border-red-200 bg-red-50 text-red-800',
    panel: 'border-red-200 bg-red-50/60',
    label: 'No Recommendation',
  },
};

export const CONFIDENCE_LEVEL_STYLES = {
  HIGH: {
    badge: 'border-blue-200 bg-blue-50 text-blue-800',
    panel: 'border-slate-200 bg-white',
    label: 'High Confidence',
  },
  MODERATE: {
    badge: 'border-slate-300 bg-slate-100 text-slate-800',
    panel: 'border-slate-200 bg-white',
    label: 'Moderate Confidence',
  },
  LOW: {
    badge: 'border-amber-200 bg-amber-50 text-amber-900',
    panel: 'border-amber-200 bg-amber-50/40',
    label: 'Low Confidence',
  },
  UNAVAILABLE: {
    badge: 'border-slate-300 bg-slate-100 text-slate-600',
    panel: 'border-slate-200 bg-slate-50',
    label: 'Unavailable',
  },
};

export const SIMULATION_OUTCOME_STYLES = {
  IMPROVED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  WORSENED: 'border-red-200 bg-red-50 text-red-800',
  UNCHANGED: 'border-slate-300 bg-slate-100 text-slate-700',
  'INSUFFICIENT DATA': 'border-amber-200 bg-amber-50 text-amber-900',
};

export const SIMULATION_DELAY_OPTIONS = [0, 1, 2, 4, 6];

export const SIMULATION_OVERRIDE_FIELDS = [
  { key: 'wind_speed', label: 'Wind Speed', unit: 'km/h', min: 0, max: 250, step: 1, defaultValue: 60 },
  { key: 'wind_gusts', label: 'Wind Gusts', unit: 'km/h', min: 0, max: 300, step: 1, defaultValue: 85 },
  { key: 'precipitation', label: 'Precipitation', unit: 'mm/h', min: 0, max: 200, step: 0.5, defaultValue: 15 },
  { key: 'snowfall', label: 'Snowfall', unit: 'cm/h', min: 0, max: 100, step: 0.5, defaultValue: 3 },
  { key: 'visibility', label: 'Visibility', unit: 'm', min: 0, max: 50000, step: 100, defaultValue: 800 },
  { key: 'temperature', label: 'Temperature', unit: '°C', min: -60, max: 60, step: 1, defaultValue: 2 },
];

export const PLATFORM_MODULES = [
  {
    name: 'Routing Engine',
    app: 'routing',
    description: 'Truck corridor planning, waypoints, and route geometry management.',
  },
  {
    name: 'Weather Intelligence',
    app: 'weather',
    description: 'Real-time and forecasted atmospheric conditions along freight corridors.',
  },
  {
    name: 'Risk Assessment Engine',
    app: 'risk_engine',
    description: 'Segment-level hazard scoring for wind, visibility, ice, and precipitation.',
  },
  {
    name: 'Safety Recommendations',
    app: 'recommendations',
    description: 'Actionable rerouting, speed, and departure window advisories.',
  },
  {
    name: 'Scenario Simulations',
    app: 'simulations',
    description: 'Departure timing and severe-weather impact modeling for fleet dispatch.',
  },
  {
    name: 'Authentication',
    app: 'accounts',
    description: 'Session-based registration, login, CSRF protection, and protected dashboard routes.',
  },
  {
    name: 'User History',
    app: 'history',
    description: 'PostgreSQL-backed per-user route, recommendation, and simulation records.',
  },
];
