# WeatherRoute AI

**Intelligent Weather-Aware Truck Routing and Transportation Safety Platform**

## Project Overview

WeatherRoute AI is a full-stack transportation safety platform designed to evaluate weather hazards along commercial truck routes and support safer routing and dispatch decisions.

**Current Scope (Phase 12 – Authentication & User History):**
- React.js + Vite + Tailwind CSS + **Leaflet + OpenStreetMap** interactive map with protected route planning, Open-Meteo checkpoint weather, load-sensitive risk scoring, route recommendations, interactive 0–48h forecast slider + heatmap, Smart Departure Time Advisor (`0h`–`+12h`), What-If Simulation Engine, Risk Hotspot & Data Confidence intelligence, **Session Authentication** (`/login`, `/register`, logout), and **Personal History Dashboard** (`/history`).
- Django + Django REST Framework backend connected to **Neon PostgreSQL** via `DATABASE_URL` (`psycopg2-binary`), featuring `accounts` (HttpOnly session cookies, CSRF protection, Django PBKDF2 password hashing, non-enumerating login errors), `history` (`RouteHistory`, `RecommendationHistory`, `SimulationHistory` with per-user ownership isolation & deduplication), plus Mapbox, Open-Meteo, `risk_engine`, `recommendations`, departure advisor, and `simulations`.
- *Decision-Support Disclaimer:* WeatherRoute AI provides weather-based decision-support suggestions and is **not** a guarantee of road safety, truck-legal routing, or a replacement for official DOT advisories, road restrictions, vehicle safety procedures, or professional driver judgment.

---

## Technology Stack

### Frontend
- React.js (`^19.1.0`)
- Vite (`^6.3.5`)
- JavaScript (ES Modules)
- Tailwind CSS (`@tailwindcss/vite`)
- Leaflet (`^1.9.x`) + OpenStreetMap tiles

### Backend
- Python (`3.11+`)
- Django (`5.2.x`)
- Django REST Framework (`3.18.x`)
- `django-cors-headers`
- `python-dotenv`
- `requests` (`2.32.3`)
- `psycopg2-binary` (PostgreSQL adapter)

### Database
- **Neon PostgreSQL** via `DATABASE_URL` (`psycopg2-binary` driver, SSL required, `CONN_HEALTH_CHECKS` enabled)
- Local **SQLite** (`db.sqlite3`) fallback when `DATABASE_URL` is unset and `DB_ENGINE=sqlite`

---

## Folder Structure

```text
WeatherRoute_AI/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── styles/
│   │   ├── utils/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   └── package.json
├── backend/
│   ├── config/
│   ├── routing/
│   ├── weather/
│   ├── risk_engine/
│   ├── recommendations/
│   ├── simulations/
│   ├── manage.py
│   ├── requirements.txt
│   └── .env.example
├── docs/
│   └── architecture.md
├── .gitignore
└── README.md
```

---

## Prerequisites

- **Node.js** 18+ and **npm** 9+
- **Python** 3.11+ and `pip`
- **Git**

---

## Environment Variable Setup

Never commit `.env` files to version control. Copy each `.env.example` file to `.env` before running the servers.

### Frontend (`frontend/.env`)
```bash
cp frontend/.env.example frontend/.env
```

Default contents:
```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api
```

### Backend (`backend/.env`)
```bash
cp backend/.env.example backend/.env
```

Default contents:
```env
SECRET_KEY=replace_with_your_secret
DEBUG=True
ALLOWED_HOSTS=localhost,127.0.0.1
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
CSRF_TRUSTED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
SESSION_COOKIE_SECURE=False
CSRF_COOKIE_SECURE=False
SESSION_COOKIE_SAMESITE=Lax
CSRF_COOKIE_SAMESITE=Lax
SESSION_COOKIE_AGE=86400
MAPBOX_ACCESS_TOKEN=your_actual_mapbox_token

# Neon PostgreSQL (recommended): overrides DB_ENGINE and enforces SSL
DATABASE_URL=postgresql://username:password@ep-example-pooler.region.aws.neon.tech/neondb?sslmode=require
DB_SSL_REQUIRE=True
DB_CONNECT_TIMEOUT=15
DB_CONN_MAX_AGE=60

# Local fallback (used only when DATABASE_URL is unset)
DB_ENGINE=sqlite
```

> **Security Note:** `MAPBOX_ACCESS_TOKEN` and `DATABASE_URL` are used exclusively on the Django backend and are never exposed to the React frontend, logs, or API error responses.
> **No Silent Fallback:** When `DATABASE_URL` is configured, Django enforces PostgreSQL with SSL (`sslmode=require` minimum when `DB_SSL_REQUIRE=True`) and will raise a configuration or sanitized `503` connectivity error rather than silently falling back to SQLite. SQLite is only used when `DATABASE_URL` is unset and `DB_ENGINE=sqlite`.

---

## Installation Instructions

### 1. Backend Installation

**Windows (PowerShell):**
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
```

**macOS / Linux:**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
```

### 2. Frontend Installation

```bash
cd frontend
npm install
```

---

## Running the Application

Start both the backend and frontend servers in separate terminals.

### Start Backend Server
```bash
cd backend
# Activate virtual environment first
python manage.py runserver
```
Backend runs at `http://127.0.0.1:8000`.

### Start Frontend Development Server
```bash
cd frontend
npm run dev
```
Frontend runs at `http://localhost:5173`.

---

## Mapbox Integration & Route Generation Workflow

1. The React route-planning form submits origin, destination, and an optional departure date/time (preserving the user's timezone offset) to Django (`POST /api/routing/routes/`).
2. Django validates the inputs and calls **Mapbox Geocoding API v6** (`GET https://api.mapbox.com/search/geocode/v6/forward`) to convert origin and destination names into validated `(latitude, longitude)` coordinates.
3. Django calls **Mapbox Directions API v5** (`GET https://api.mapbox.com/directions/v5/mapbox/driving/{orig_lon},{orig_lat};{dest_lon},{dest_lat}` with `alternatives=true`, `geometries=geojson`, `overview=full`).
4. Up to **3 genuine routes** (`Route A`, `Route B`, `Route C`) are normalized with `distance_meters`, `distance_miles`, `duration_seconds`, `duration_minutes`, GeoJSON `LineString` coordinates (`[longitude, latitude]`), and preliminary `estimated_arrival_time` (`departure_datetime + duration`, when supplied). Fewer than 3 routes are returned transparently with a limitation notice rather than fabricated or duplicated.

---

## API Endpoint Details

### 1. Health Check
- **Method & Path:** `GET /api/health/`
- **Success Response (`200 OK`):**
```json
{
  "status": "success",
  "message": "WeatherRoute AI backend is running"
}
```

### 2. Geocode Location
- **Method & Path:** `GET /api/routing/geocode/?query=<location>`
- **Success Response (`200 OK`):** Returns the top validated match (`location_name`, `latitude`, `longitude`, `feature_type`) and up to 5 candidate matches.

### 3. Generate Alternative Driving Routes
- **Method & Path:** `POST /api/routing/routes/`
- **Request Body:**
```json
{
  "origin": "Dallas, Texas",
  "destination": "Houston, Texas",
  "departure_datetime": "2026-12-17T08:00:00-06:00"
}
```
(`departure_datetime` is optional; if omitted, `estimated_arrival_time` is returned as `null`.)
- **Success Response (`200 OK`):** Returns `route_count` (1–3), resolved `origin` and `destination` coordinates, `metadata` (including `limitation_notice` when fewer than 3 alternatives exist), and `routes[]` with `route_id`, `route_name`, `distance_meters`, `distance_miles`, `duration_seconds`, `duration_minutes`, `estimated_arrival_time`, `geometry` (GeoJSON `LineString`), `origin_coordinates`, and `destination_coordinates`.

---

## Open-Meteo Weather Integration & Checkpoint Generation (Phase 3)

- **Weather Provider:** Official free [Open-Meteo Forecast API](https://open-meteo.com/en/docs) (`https://api.open-meteo.com/v1/forecast`, no API key required).
- **Hourly Variables Collected:** `temperature_2m` (°C), `relative_humidity_2m` (%), `wind_speed_10m` (km/h), `wind_gusts_10m` (km/h), `precipitation` (mm), `rain` (mm), `snowfall` (cm), `weather_code` (WMO code + description), and `visibility` (m, when available).
- **Checkpoint Spacing Logic:** Reads the route's actual GeoJSON `LineString` (`[longitude, latitude]`) vertices, computes geodesic Haversine segment lengths along the route, and interpolates ordered, deduplicated checkpoints including origin and destination:
  - Routes `<= 50 mi`: every **10 miles**
  - Routes `50–250 mi`: every **25 miles**
  - Routes `> 250 mi`: every **50 miles**
- **Proportional ETA & Forecast Matching:** Computes each checkpoint's arrival time proportionally (`departure_datetime + duration_seconds * (distance_from_origin / total_distance)`) while preserving the user's timezone, then matches the closest UTC hourly forecast within a ±60-minute window.
- **Data Limitations:** Forecasts outside Open-Meteo's available forecast horizon (typically 7 days, with primary fidelity within 48 hours) or missing hourly values are marked `available: false` or `partial_data: true` with explicit `missing_fields`—missing data is never invented or treated as safe. Caching (`15` minutes by default via Django cache) avoids redundant calls.

### 4. Generate Route Weather Checkpoints
- **Method & Path:** `POST /api/weather/route-checkpoints/`
- **Request Body:**
```json
{
  "route_id": "route_1",
  "geometry": {
    "type": "LineString",
    "coordinates": [[-96.799759, 32.781339], [-95.363433, 29.760496]]
  },
  "distance_miles": 241.76,
  "duration_seconds": 13076.89,
  "departure_datetime": "2026-12-17T08:00:00-06:00"
}
```
- **Success Response (`200 OK`):** Returns `route_id`, `spacing_miles`, `checkpoint_count`, `summary` (`available_count`, `partial_count`, `unavailable_count`), and ordered `checkpoints[]` with coordinates, `distance_from_origin_miles`, `estimated_arrival_time`, and `weather`.

### 5. Coordinate Weather Forecast Lookup
- **Method & Path:** `GET /api/weather/forecast/?latitude=<lat>&longitude=<lon>&timestamp=<optional ISO 8601>`
- **Success Response (`200 OK`):** Returns the matched Open-Meteo hourly weather object for the requested coordinate and timestamp.

---

## Weather & Load-Sensitive Risk Assessment Engine (Phase 4)

> **Important Disclaimer:** WeatherRoute AI's risk engine is a weather-based decision-support tool using configurable application thresholds. It does **not** certify road safety or replace official road restrictions, DOT advisories, vehicle safety procedures, or professional driver judgment.

- **Architecture (`backend/risk_engine/`):** Deterministic, modular evaluators in `services/` (`wind_risk.py`, `precipitation_risk.py`, `snowfall_risk.py`, `visibility_risk.py`, `load_adjustment.py`, `risk_explanation.py`, `risk_calculator.py`) driven by centralized rules in `configuration.py`.
- **Classification Thresholds (0–100):**
  - `0–24`: `LOW`
  - `25–49`: `MODERATE`
  - `50–74`: `HIGH`
  - `75–100`: `SEVERE`
  - Missing all factors: `UNKNOWN` (score `null`, `data_status: "UNAVAILABLE"`)
- **Configurable Scoring Weights:**
  - Wind (sustained + gusts): **35%**
  - Rain / total precipitation: **30%**
  - Snowfall rate: **25%**
  - Horizontal visibility: **10%**
- **Load-Sensitive Profiles:**
  - `STANDARD_TRUCK` (default assumption when omitted)
  - `EMPTY_OR_LIGHT_LOAD` (increases wind/gust sensitivity due to lower trailer mass)
  - `HEAVY_LOAD` (modestly increases wet/snow braking risk without inflating wind blowover risk)
  - `HIGH_PROFILE_CARGO` (increases wind/gust sensitivity due to tall aerodynamic profile)
- **Missing-Data Handling:** Unavailable factors are excluded and remaining weights are re-normalized (`data_status: "PARTIAL"`). Missing weather values are never treated as zero-risk weather, and road ice/accumulation is never inferred from temperature alone.

### 6. Assess Route Risk
- **Method & Path:** `POST /api/risk/assess-route/`
- **Request Body:** `{ "route_id": "route_1", "load_profile": "STANDARD_TRUCK", "checkpoints": [...] }`
- **Success Response (`200 OK`):** Returns `route_id`, resolved `load_profile`, `route_summary` (counts per risk level, average/highest score, peak checkpoint, availability %, and disclaimer), and enriched per-checkpoint factor scores and explanations.

### 7. Assess Single Checkpoint Risk
- **Method & Path:** `POST /api/risk/assess-checkpoint/`
- **Request Body:** `{ "checkpoint_id": "checkpoint_1", "load_profile": "HIGH_PROFILE_CARGO", "weather": {...} }`
- **Success Response (`200 OK`):** Returns the single checkpoint's `risk_assessment` object.

---

## Intelligent Route Recommendation Engine (Phase 5)

> **Important Disclaimer:** Route recommendations are weather-based decision-support suggestions derived from forecast risk exposures. They never guarantee road safety and do not replace official DOT advisories, road restrictions, vehicle safety inspections, or professional driver judgment.

- **Architecture (`backend/recommendations/`):** Modular deterministic pipeline in `services/` (`risk_exposure_calculator.py`, `route_comparison.py`, `recommendation_explanation.py`, `recommendation_engine.py`) configured via `configuration.py`.
- **Weather Exposure Calculation:** Uses midpoint interval partitioning between ordered route checkpoints (`0` to `distance_miles`) so exposure miles across `SEVERE`, `HIGH`, `MODERATE`, `LOW`, and `UNKNOWN` remain consistent across routes with different checkpoint spacing and never exceed total route distance. Unknown-weather segments are tracked separately and never treated as low-risk.
- **Priority Ranking Criteria:** Routes are ranked deterministically in priority order:
  1. Sufficient weather data coverage (`>= 50%` conditional threshold)
  2. Lowest `severe_exposure_miles`
  3. Lowest `high_exposure_miles`
  4. Lowest weighted `overall_risk_exposure_index`
  5. Lowest `unknown_exposure_miles`
  6. Lowest `average_risk_score`
  7. Shortest `duration_minutes`
  8. Shortest `distance_miles`
  9. Deterministic `route_id` tie-breaker
- **Recommendation Status Definitions:**
  - `RECOMMENDED`: Preferred route has `0` severe exposure miles, `<= 15` high-risk exposure miles, `>= 80%` weather coverage, and `<= 49` average risk score.
  - `CONDITIONAL`: Preferred route meets minimum `>= 50%` weather coverage, but carries severe exposure, elevated high-risk exposure, incomplete weather coverage (`< 80%`), or average risk score `> 49`.
  - `NO_RECOMMENDATION`: No route meets minimum weather coverage criteria (`recommended_route_id: null`).

### 8. Evaluate Route Recommendations
- **Method & Path:** `POST /api/recommendations/evaluate/`
- **Request Body:** `{ "load_profile": "STANDARD_TRUCK", "routes": [ { "route_id", "route_name", "distance_miles", "duration_minutes", "geometry", "checkpoints": [...] } ] }`
- **Success Response (`200 OK`):** Returns `recommendation_status`, `recommended_route_id`, `message`, `routes_evaluated`, `criteria`, `disclaimer`, and all `ranked_routes[]` with exposure miles, metrics, explanations, and trade-offs.

---

## Interactive Map & Route Visualization (Phase 6)

- **Mapping Library & Tiles:** Uses **Leaflet** with free **OpenStreetMap** standard raster tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) and displays official OpenStreetMap attribution (`© OpenStreetMap contributors`). Please respect the [OpenStreetMap Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/) (avoid heavy automated scraping or bulk tile caching).
- **Route Polyline Visualization:** Converts Phase 2 GeoJSON `LineString` (`[longitude, latitude]`) coordinates into Leaflet `[latitude, longitude]` polylines, highlighting the selected route and preferred recommended route while keeping alternative routes distinguishable and clickable.
- **Origin, Destination & Checkpoint Markers:** Displays distinct `O` (Origin) and `D` (Destination) markers plus ordered, deduplicated weather checkpoint circle markers colored consistently by Phase 4 classification:
  - `LOW`: Green (`#22c55e`)
  - `MODERATE`: Yellow (`#eab308`)
  - `HIGH`: Orange (`#f97316`)
  - `SEVERE`: Red (`#ef4444`)
  - `UNKNOWN` / unassessed: Neutral grey (`#94a3b8`)
- **Map Controls & Inspector:** Includes Zoom In/Out, **Fit Selected Route**, **Show All Routes**, **Hide/Show Checkpoints**, **Hide/Show Alternatives**, a compact **Risk Legend**, and a **Checkpoint Inspector** panel showing full weather metrics, availability status, factor scores, and risk explanations when any checkpoint marker is clicked.
- **Known Limitations:** Requires client access to OpenStreetMap tile servers for background imagery; if tiles fail to load, a fallback notice is shown while route polylines and checkpoints remain interactive.

---

## Weather Heatmap & 0–48 Hour Forecast Slider (Phase 7)

> **Heatmap Limitation Notice:** The weather heatmap is built from sampled point-based Open-Meteo forecasts at route checkpoints and interpolated corridor bands between adjacent valid checkpoints. It is **not** live weather radar, satellite imagery, or continuous weather measurements, and unknown-forecast segments are never interpolated.

- **0–48h Forecast Endpoint (`POST /api/weather/route-forecast/`):**
  - Accepts `{ "route_id", "checkpoints": [...], "horizon_hours": 48, "reference_datetime": "...", "load_profile": "STANDARD_TRUCK", "selected_hour_offset": 0 }`.
  - Reuses cached Open-Meteo hourly data (`temperature_2m`, `relative_humidity_2m`, `wind_speed_10m`, `wind_gusts_10m`, `precipitation`, `rain`, `snowfall`, `weather_code`, `visibility`) and evaluates Phase 4 risk scores server-side for every hour (`0..48`) in a single request so slider scrubbing triggers zero per-hour API calls.
- **ETA-Based vs. Exploratory Forecast Modes:**
  - **Original ETA-Based Assessment (Phases 3–5):** Evaluates weather at each checkpoint's proportional truck arrival time (`departure_datetime + elapsed_travel_time`) and powers Phase 5 route recommendations.
  - **Exploratory 0–48h Forecast View (Phase 7):** Lets dispatchers scrub across `+0h` to `+48h` (with `0h`, `12h`, `24h`, `36h`, `48h` markers, Prev/Next/Reset controls, Forecast Summary, and toggleable Heatmap) without altering original ETA records or Phase 5 recommendations.

---

## Smart Departure Time Advisor (Phase 8)

- **Methodology:** Evaluates configurable non-cumulative departure offsets (`[0, 1, 2, 4, 6, 12]` hours from the user's base `departure_datetime` while preserving timezone) across all genuine route alternatives.
- **Pipeline per Scenario:**
  1. Recomputes proportional checkpoint arrival times for the shifted departure time.
  2. Matches cached Open-Meteo hourly forecasts to each shifted checkpoint ETA.
  3. Calls Phase 4's `risk_engine` with the active vehicle/load profile.
  4. Computes Phase 5 distance-weighted exposure miles (`severe`, `high`, `moderate`, `low`, `unknown`) without double-counting segments.
  5. Ranks scenarios deterministically by sufficient weather coverage (`>= 50%`), lowest severe exposure, lowest high exposure, lowest overall risk exposure index, lowest unknown exposure, lowest average risk score, travel duration, and earliest departure offset.
- **Recommendation Statuses:** `RECOMMENDED`, `CONDITIONAL`, or `NO_RECOMMENDATION` (returned whenever all scenarios lack minimum forecast coverage; missing weather data is never treated as zero risk).
- **Known Limitations:** Bounded by Open-Meteo's ~7-day forecast horizon; scenarios extending past available hourly timestamps are marked `UNAVAILABLE` without fabricated forecasts. Does not account for hours-of-service (HOS) regulations, dock appointment windows, or live traffic.

### 9. Evaluate Departure Time Scenarios
- **Method & Path:** `POST /api/departure-advisor/evaluate/`
- **Request Body:**
```json
{
  "routes": [ { "route_id": "route_1", "route_name": "Route A", "distance_miles": 241.76, "duration_seconds": 13076.89, "geometry": { "type": "LineString", "coordinates": [...] } } ],
  "checkpoints_by_route": { "route_1": [...] },
  "departure_datetime": "2026-12-17T08:00:00-06:00",
  "load_profile": "STANDARD_TRUCK",
  "scenario_offsets": [0, 1, 2, 4, 6, 12]
}
```
- **Success Response (`200 OK`):** Returns `recommended_scenario_id`, `recommendation_status`, `recommendation_explanation`, `benefits`, `trade_offs`, `unavailable_notes`, `disclaimer`, and `scenarios[]` with per-route risk scores, exposure miles, and `checkpoint_assessments[]`.

---

## What-If Simulation Engine (Phase 9)

- **Purpose:** Evaluates isolated hypothetical changes without mutating baseline ETA weather records, Phase 5 recommendations, or cached forecasts.
- **Supported Scenario Types:**
  - **Weather Factor Overrides:** Override `wind_speed` (`0–250 km/h`), `wind_gusts` (`0–300 km/h`), `precipitation` (`0–200 mm/h`), `rain` (`0–200 mm/h`, API alias), `snowfall` (`0–100 cm/h`), `visibility` (`0–100000 m` backend / `0–50000 m` UI slider/input), or `temperature` (`-60–60 °C`) across all checkpoints or a selected subset (`affected_checkpoint_ids`). Overridden fields are tagged `overridden_fields` (`original -> simulated`) and marked `SIMULATED`.
  - **Load Profile Overrides:** Switch between `STANDARD_TRUCK`, `EMPTY_OR_LIGHT_LOAD`, `HEAVY_LOAD`, and `HIGH_PROFILE_CARGO` via the existing Phase 4 `risk_engine`.
  - **Departure Delay Shifts:** Delay departure by `0–48` hours (default presets: `0h`, `+1h`, `+2h`, `+4h`, `+6h`), recomputing checkpoint ETAs and fetching matched Open-Meteo forecasts (`FORECAST_SHIFTED`) while keeping explicit weather overrides `SIMULATED`.
  - **Combined Simulations:** Apply weather overrides, load profile changes, and departure delays simultaneously and compare Baseline vs. Simulated risk scores, exposure miles, and preferred route ranking (`preferred_route_changed`).
- **Known Limitations:** Hypothetical simulations use deterministic heuristics and user overrides; they are **not** real meteorological forecasts or official safety certifications. Under the Phase 4 precipitation model, when `snowfall > 0` and `rain == 0`, precipitation risk evaluates `rain` to avoid double-counting snow.

### 10. Run What-If Simulation
- **Method & Path:** `POST /api/simulations/what-if/`
- **Request Body:**
```json
{
  "simulation_name": "Heavy Rain and Heavy Cargo",
  "routes": [ { "route_id": "route_1", "route_name": "Route A", "distance_miles": 241.76, "duration_seconds": 13076.89, "geometry": { "type": "LineString", "coordinates": [...] } } ],
  "baseline_assessments": { "load_profile": "STANDARD_TRUCK", "departure_datetime": "2026-12-17T08:00:00-06:00", "routes": { "route_1": { "checkpoints": [...] } } },
  "load_profile": "HEAVY_LOAD",
  "departure_delay_hours": 2,
  "weather_overrides": { "wind_speed": 65, "precipitation": 20, "rain": 20 },
  "affected_checkpoint_ids": [],
  "apply_to_all_checkpoints": true
}
```
- **Success Response (`200 OK`):** Returns `simulation_id`, `simulation_name`, immutable `baseline` snapshot, `simulated` snapshot, `comparison` (`risk_score_change`, exposure changes, `preferred_route_changed`, `explanation`), and `disclaimer`.

---

## Neon PostgreSQL Database Integration (Phase 10)

- **Configuration Precedence (`backend/config/db_config.py`):**
  1. `DATABASE_URL`: Parses `postgresql://` or `postgres://` connection strings cleanly, preserves percent-encoded credentials and query options (`sslmode`, `channel_binding`), enforces SSL (`sslmode=require` minimum when `DB_SSL_REQUIRE=True`), sets `connect_timeout` (`DB_CONNECT_TIMEOUT`, default `15s`), and enables `CONN_HEALTH_CHECKS=True` (`DB_CONN_MAX_AGE`, default `60s`) to handle Neon serverless compute auto-suspend smoothly.
  2. `DB_ENGINE=postgresql`: Supports manual `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` settings if `DATABASE_URL` is omitted.
  3. **Local SQLite Fallback:** Used only when `DATABASE_URL` is unset and `DB_ENGINE=sqlite`. Configured PostgreSQL connections never silently fall back to SQLite.
- **Database Health Check (`GET /api/health/db/`):** Executes `SELECT 1` without revealing credentials; returns `200 OK` (`connected`, `database_vendor`, `ssl_required`) or `503 Service Unavailable` with a sanitized error message. All DRF views sanitize `OperationalError`, `InterfaceError`, and `DatabaseError` via `config.exceptions.custom_exception_handler`.
- **Fresh Environment Setup & Migration Commands:**
```bash
cd backend
cp .env.example .env   # Add your Neon DATABASE_URL and MAPBOX_ACCESS_TOKEN
python manage.py check --database default
python manage.py makemigrations --check --dry-run
python manage.py migrate
python manage.py showmigrations
```
- **Quick Database Verification:** Call `GET /api/health/db/` or run:
```bash
cd backend
python manage.py check --database default
```

---

## Risk Hotspot Intelligence & Weather Data Confidence (Phase 11)

> **Important Assumptions & Limitations:**
> - Risk hotspots are derived strictly from **sampled weather checkpoints** along the route corridor, **not** live roadside sensors, RWIS stations, or pavement cameras.
> - Weather-data confidence measures data availability, field completeness, timestamp alignment, and forecast freshness—it is **not** a guarantee of meteorological forecast accuracy or road safety.
> - All risk scores remain deterministic **heuristic** assessments and do **not** replace official DOT advisories, weather service warnings, road restrictions, or professional driver judgment.

- **Risk Hotspot Identification (`backend/risk_engine/services/hotspot_service.py`):**
  - Deduplicates and sorts checkpoints by route distance, evaluates Phase 4 risk assessments, keeps isolated `HIGH` or `SEVERE` checkpoints (a single severe checkpoint never disappears), and groups contiguous `HIGH`/`SEVERE` checkpoints separated by `<= 55.0` route miles (configurable via `WEATHERROUTE_HOTSPOT_CONFIG`).
  - Outputs ordered hotspot clusters with `severity` (`HIGH` or `SEVERE`), `start_distance_miles`, `end_distance_miles`, `affected_distance_miles` (when `>= 2` checkpoints span a segment; `null` for point hotspots), `peak_risk_score`, actual peak checkpoint coordinates, `checkpoint_ids`, contributing weather factors/metrics, and deterministic explanations. Unknown (`UNKNOWN`) checkpoints are tracked explicitly and never treated as low-risk breaks.
- **Weather Data Confidence Engine (`backend/weather/services/confidence_service.py`):**
  - Completely independent from Phase 4 risk severity (a severe storm forecast with complete, well-aligned, fresh data achieves **HIGH** confidence).
  - Weighted scoring across **Field Completeness** (`45%`), **ETA Time Alignment** (`35%`), and **Forecast Freshness** (`20%`), with bands: `80–100` (**HIGH**), `50–79` (**MODERATE**), `1–49` (**LOW**), and no usable data / invalid coordinates (**UNAVAILABLE**).
  - Missing fetch timestamps (`fetched_at`) are marked `UNKNOWN` freshness (never assumed fresh) and apply an uncertainty penalty rather than inflating confidence; stale records (`> 24h` old) are distinguished from unavailable forecasts; simulated overrides apply a transparent deduction and are labeled `SIMULATED`.
- **New API Endpoints:**
  - `POST /api/risk/hotspots/` — Accepts `{ "route_id", "checkpoints": [...], "load_profile", "max_grouping_gap_miles" }` and returns `hotspots[]` and `hotspot_summary`.
  - `POST /api/weather/data-confidence/` — Accepts `{ "route_id", "checkpoints": [...], "reference_datetime" }` and returns `overall_confidence_score`, `overall_confidence_level`, `insufficient_data`, `top_reduction_reasons`, `data_quality_summary`, and per-checkpoint `checkpoints[]`.
  - Hotspot and confidence summaries are also embedded directly in `/api/risk/assess-route/`, `/api/weather/route-checkpoints/`, `/api/weather/route-forecast/` (`hourly_intelligence`), `/api/recommendations/evaluate/`, `/api/departure-advisor/evaluate/`, and `/api/simulations/what-if/` (strictly isolated per scenario/baseline).

---

## Authentication & User History (Phase 12)

- **Authentication Architecture (`backend/accounts/`):**
  - Uses Django's built-in `User` model with PBKDF2 password hashing and `HttpOnly`, `SameSite=Lax` session cookies (`SESSION_COOKIE_HTTPONLY=True`, configurable `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `SESSION_COOKIE_AGE`).
  - CSRF protection is enforced via `accounts.authentication.CsrfSessionAuthentication` (`401 Unauthorized` when unauthenticated; `403 Forbidden` on missing/invalid CSRF token) and `CSRF_TRUSTED_ORIGINS` + `CORS_ALLOW_CREDENTIALS=True`.
  - In local Vite development (`frontend/vite.config.js`), `/api` proxies seamlessly to `http://127.0.0.1:8000` so session & CSRF cookies remain same-origin without storing any credentials or session IDs in `localStorage`.
  - Failed login attempts always return a generic `"Invalid username or password."` error without revealing whether a username or email exists. Newly registered users default to `is_staff=False` and `is_superuser=False`.
- **Auth Endpoints:**
  - `GET /api/auth/csrf/` — Issues CSRF cookie and returns `csrfToken`.
  - `POST /api/auth/register/` — Validates `username`, `email`, `password`, and `confirm_password` against uniqueness and Django password validators (`201 Created`).
  - `POST /api/auth/login/` — Authenticates credentials and creates an `HttpOnly` session (`200 OK`).
  - `POST /api/auth/logout/` — Invalidates the active session (`200 OK`).
  - `GET /api/auth/me/` — Returns current user details (`200 OK`) or `401 Unauthorized` when unauthenticated/expired.
- **Persistent User History (`backend/history/`):**
  - Stores compact, PostgreSQL-backed `RouteHistory`, `RecommendationHistory`, and `SimulationHistory` models (`JSONField`, composite `(user, -created_at)` and `(user, request_hash)` indexes, snapshot size limits, and 120-second duplicate request deduplication without saving raw multi-thousand-point route geometries or sensitive tokens).
  - Automatically persists completed route evaluations, recommendation evaluations, and What-If simulations when the caller is authenticated (failed or guest operations never write to another user's history).
- **History Endpoints (All require authentication & enforce strict `user=request.user` ownership):**
  - `GET /api/history/summary/` — Per-user counts and latest records.
  - `GET /api/history/routes/` — Paginated route history (`?page=1&page_size=10`).
  - `GET / DELETE /api/history/routes/{id}/` — Inspect or delete an owned route history record (`404 Not Found` if unowned/missing).
  - `GET /api/history/recommendations/` & `DELETE /api/history/recommendations/{id}/`
  - `GET /api/history/simulations/` & `DELETE /api/history/simulations/{id}/`

---

## Enterprise UI/UX & Accessibility Architecture (Phase 13)

- **Restrained Enterprise Visual Design System:**
  - Light off-white canvas (`#F8FAFC`), crisp `#FFFFFF` cards, deep charcoal text (`#0F172A`), subtle `#E2E8F0` / `#CBD5E1` borders, and a single primary accent (`#1D4ED8` / Tailwind `blue-700`) without glowing effects, neon colors, or promotional gradients.
  - Risk severity (`LOW`, `MODERATE`, `HIGH`, `SEVERE`, `UNKNOWN`) and recommendation statuses (`RECOMMENDED`, `CONDITIONAL`, `NO_RECOMMENDATION`) use muted, high-contrast semantic tokens paired explicitly with text labels so status never relies on color alone.
  - Weather Data Confidence panels remain visually separated in cool neutral/blue tones so data quality is never confused with road safety.
  - Simulated What-If results are structurally distinguished via `[SIMULATED]` badges and a left accent border (`border-l-4 border-l-blue-700`) rather than synthetic forecast styling.
- **Performance & Bundle Splitting:**
  - All pages (`DashboardPage`, `HistoryPage`, `LoginPage`, `RegisterPage`) and the Leaflet `RouteMap` component load lazily via `React.lazy` + `Suspense`, alongside `vite.config.js` manual vendor chunking (`react-vendor`, `leaflet-vendor`) to keep every production JS chunk well under 500 kB.
- **Accessibility & Responsive Layout:**
  - Verified desktop (`1440px`, `1280px`), tablet (`768px`), and mobile (`375px`, `390px`) viewports with zero horizontal overflow, semantic HTML landmarks, `:focus-visible` keyboard rings, `prefers-reduced-motion` support, tabular numeric alignment (`tabular-nums`), and inline two-step delete confirmations in Dispatch History.

---

## Active Workspace Persistence & Recovery (Phase 14)

- **Workspace vs. Dispatch History Separation (`backend/workspace/`):**
  - `workspace.ActiveWorkspace` (`OneToOneField` per authenticated `User`) stores the active unfinished route planning session (`origin`, `destination`, `departure_input`, `load_profile`, `selected_route_id`, and JSON snapshot of route geometry, weather/risk assessments, recommendations, exploratory `0–48h` forecast slider state, departure advisor results, and What-If simulation controls/results).
  - Completely separate from `history` (`RouteHistory`, `RecommendationHistory`, `SimulationHistory`): auto-saving or explicitly clearing the active workspace never creates or deletes Dispatch History records.
- **API Endpoints (`GET`, `PUT`, `DELETE /api/workspace/`):**
  - Require session authentication + CSRF protection and enforce strict `request.user` ownership, JSON payload validation, recursive secret-key stripping, configurable UTF-8 size limits (`WEATHERROUTE_MAX_WORKSPACE_BYTES`, default `3.0 MiB`), SHA-256 no-op deduplication (`unchanged: true`), and optimistic concurrency control via `version` / `base_version` (`409 Conflict` with `server_workspace` when a delayed save conflicts with a newer server revision).
- **Frontend Sync & Local Recovery (`useActiveWorkspace`, `workspaceUtils.js`, `WorkspaceStatusBar.jsx`):**
  - Hydrates active workspace after login/refresh without triggering save loops or repeating external weather/routing calls, and clearly notes when restored forecasts are historical snapshots.
  - Debounces form input updates (`750 ms`) and flushes structural actions quickly (`150 ms`) through a single-flight serialized save queue.
  - Maintains user-scoped `localStorage` backups (`weatherroute_active_workspace_v1_user_<id>`) on pending/offline failures, automatically resynchronizes via `subscribeBackendReachable` and browser `online` events, discards corrupted backups safely, purges local drafts on logout, and resolves version conflicts without silently overwriting newer server data.

---

## Error Handling, Reliability & Known Limitations (Phase 15)

- **Centralized Backend Error Normalization (`config.exceptions.custom_exception_handler`):**
  - Normalizes DRF exceptions (`NotAuthenticated`, `PermissionDenied`, `ParseError`, `ValidationError`) into structured JSON `{ status: "error", error_code, message }` payloads, maps Neon PostgreSQL connection/driver errors to sanitized `503 DATABASE_UNAVAILABLE` responses without falling back to SQLite or exposing credentials, and catches unhandled runtime exceptions as sanitized `500 internal_server_error` JSON responses (never leaking stack traces or HTML debug pages).
- **Frontend API Resilience & Request Race Prevention:**
  - `extractSafeApiErrorMessage` and `normalizeNetworkError` (`frontend/src/utils/apiErrorUtils.js`) strip raw HTML/traceback bodies, normalize empty Vite proxy `5xx` gateway errors and `TypeError` network failures cleanly, and handle truncated JSON safely.
  - Coalesces concurrent `GET /api/health/`, `/api/auth/csrf/`, `/api/auth/me/`, and `/api/workspace/` requests (`createCoalescedRequest`) and enforces duplicate-submit + `requestIdRef` / `resetEpochRef` cancellation guards across planning, weather, risk, recommendation, forecast, departure-advisor, simulation, and history views.
- **Known Limitations:**
  - Weather forecasts and hazard assessments rely on Open-Meteo point forecasts sampled at ordered corridor checkpoints (~10, 25, or 50 mi spacing) rather than live roadside RWIS sensors or continuous weather radar.
  - Route risk scores (`0–100`), hotspot severity, and route/departure recommendations are deterministic heuristic decision-support tools and do **not** guarantee road safety or replace official DOT advisories, winter chain laws, or driver judgment.
  - Free-tier upstream providers (Open-Meteo, Nominatim, OSRM) enforce rate limits; transient `429`/timeout errors mark affected weather checkpoints as unavailable rather than assuming low risk.

---

## Render Production Readiness Configuration (Phase 16)

- **HTTPS, Reverse Proxy & Cross-Site Auth (`backend/config/settings.py`):**
  - When `DEBUG=False`, Django automatically enables `SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')`, `SECURE_SSL_REDIRECT=True`, `SECURE_HSTS_SECONDS=31536000` (with subdomain inclusion disabled for shared platform domains), `SESSION_COOKIE_SECURE=True`, `CSRF_COOKIE_SECURE=True`, and defaults `SESSION_COOKIE_SAMESITE` / `CSRF_COOKIE_SAMESITE` to `'None'` for separate Vercel frontend + Render backend origins (while preserving `HTTP`/`SameSite=Lax` when `DEBUG=True`).
  - Wildcard `*` CORS origins are rejected alongside `CORS_ALLOW_CREDENTIALS = True`, and trailing slashes in `CORS_ALLOWED_ORIGINS` / `CSRF_TRUSTED_ORIGINS` are stripped automatically.
  - DRF `BrowsableAPIRenderer` is automatically disabled when `DEBUG=False` (retaining strict `JSONRenderer` responses).
- **Static Files (`WhiteNoise`):**
  - Configured `STATIC_ROOT = BASE_DIR / 'staticfiles'`, `whitenoise==6.12.0` (`WhiteNoiseMiddleware` immediately after `SecurityMiddleware`), and `CompressedManifestStaticFilesStorage` when `DEBUG=False`.
- **Render Build & Start Commands (Root Directory: `backend`, `PYTHON_VERSION=3.11.9`):**
  - **Build Command:** `pip install -r requirements.txt && python manage.py migrate --noinput && python manage.py collectstatic --noinput`
  - **Start Command:** `gunicorn config.wsgi:application`
  - **Pre-Deploy / Migration Command (if separate from Build Command):** `python manage.py migrate --noinput`
- **Production Open-Meteo Rate-Limit Resilience:**
  - **Coordinate Batching & Deduplication (`weather/services/open_meteo_service.py`):** Checkpoints across routes, forecast windows, smart departure advisor scenarios, and simulations are deduplicated (`~110m` spatial key) and fetched through Open-Meteo's multi-coordinate endpoint in bounded chunks (`OPEN_METEO_BATCH_SIZE=25`). Failed batches never silently degrade into 1-by-1 request bursts.
  - **Shared PostgreSQL Weather Cache (`weather/cache_backend.py`):** When PostgreSQL (`DATABASE_URL` / `postgresql`) is configured, Django uses `SafeDatabaseCache` on table `weather_cache_entries` (created idempotently by migration `weather/migrations/0001_weather_cache_table.py`) so cached weather (`OPEN_METEO_CACHE_TTL_SECONDS=1800`) is shared across Gunicorn workers and survives Render restarts/sleep. Local SQLite development retains `LocMemCache`.
  - **Cooldown & Explicit Stale Fallback:** Upstream `429` triggers a short shared cooldown (`OPEN_METEO_RATE_LIMIT_COOLDOWN_SECONDS=60`). During `429`, `5xx`, or timeout, bounded previously cached entries within `OPEN_METEO_STALE_TTL_SECONDS=21600` (6h) are served with explicit metadata (`is_stale_fallback: true`, `data_source: "Open-Meteo Forecast API (Stale Fallback Cache)"`) and an age/fallback reduction in `confidence_service.py`; uncached entries fail honestly without inventing weather values.

---

## Running Tests & Checks

### Backend Tests (All Apps or Specific App)
> Note: When `DATABASE_URL` points to Neon PostgreSQL (`-pooler`), `config.test_runner.NeonAwareDiscoverRunner` automatically terminates idle pooler sessions on the temporary `test_*` database during teardown. Use `--keepdb` on repeat test runs against remote Neon to reuse the test database and save migration setup time.

```bash
cd backend
python manage.py check --database default
python manage.py makemigrations --check --dry-run
python manage.py test
python manage.py test --keepdb
python manage.py test config accounts history workspace -v 2
python manage.py test routing weather risk_engine recommendations simulations -v 2
```

### Frontend Unit Tests, Lint & Build
```bash
cd frontend
npm test
npm run lint
npm run build
```
