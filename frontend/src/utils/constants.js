export const APP_INFO = {
  name: 'WeatherRoute AI',
  tagline: 'Intelligent Weather-Aware Truck Routing & Transportation Safety Platform',
  phase: 'Phase 12 – Authentication & User History',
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
    badge: 'border-green-500/40 bg-green-500/15 text-green-300',
    tile: 'border-green-500/30 bg-green-500/10 text-green-300',
  },
  MODERATE: {
    badge: 'border-yellow-500/40 bg-yellow-500/15 text-yellow-300',
    tile: 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300',
  },
  HIGH: {
    badge: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    tile: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
  },
  SEVERE: {
    badge: 'border-red-500/40 bg-red-500/15 text-red-300',
    tile: 'border-red-500/30 bg-red-500/10 text-red-300',
  },
  UNKNOWN: {
    badge: 'border-slate-600 bg-slate-700/40 text-slate-300',
    tile: 'border-slate-700 bg-slate-800/60 text-slate-300',
  },
};

export const RECOMMENDATION_STATUS_STYLES = {
  RECOMMENDED: {
    badge: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    panel: 'border-emerald-500/30 bg-emerald-500/5',
    label: 'Recommended',
  },
  CONDITIONAL: {
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    panel: 'border-amber-500/30 bg-amber-500/5',
    label: 'Conditional',
  },
  NO_RECOMMENDATION: {
    badge: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    panel: 'border-rose-500/30 bg-rose-500/5',
    label: 'No Recommendation',
  },
};

export const CONFIDENCE_LEVEL_STYLES = {
  HIGH: {
    badge: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
    panel: 'border-cyan-500/30 bg-cyan-500/5',
    label: 'High Confidence',
  },
  MODERATE: {
    badge: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200',
    panel: 'border-indigo-500/30 bg-indigo-500/5',
    label: 'Moderate Confidence',
  },
  LOW: {
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
    panel: 'border-amber-500/30 bg-amber-500/5',
    label: 'Low Confidence',
  },
  UNAVAILABLE: {
    badge: 'border-slate-600 bg-slate-800/80 text-slate-300',
    panel: 'border-slate-700 bg-slate-900/70',
    label: 'Unavailable',
  },
};

export const SIMULATION_OUTCOME_STYLES = {
  IMPROVED: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  WORSENED: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  UNCHANGED: 'border-slate-600 bg-slate-700/40 text-slate-300',
  'INSUFFICIENT DATA': 'border-amber-500/40 bg-amber-500/15 text-amber-300',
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
