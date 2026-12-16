# WeatherRoute AI

**Intelligent Weather-Aware Truck Routing and Transportation Safety Platform**

## Project Overview

WeatherRoute AI is a full-stack transportation safety platform designed to evaluate weather hazards along commercial truck routes and support safer routing and dispatch decisions.

**Current Scope (Phase 3 – Open-Meteo Weather Integration & Route Checkpoints):**
- React.js + Vite + Tailwind CSS frontend with route planning, route comparison cards, and interactive checkpoint weather inspection (loading, loaded, partial data, unavailable forecast, and API error states).
- Django + Django REST Framework backend integrating **Mapbox Geocoding API v6**, **Mapbox Directions API v5**, and the free **Open-Meteo Forecast API** (no API key required) with Django caching.
- Route checkpoint generation along actual GeoJSON `LineString` geometry at adaptive 10 / 25 / 50-mile intervals with proportional timezone-aware ETA matching.
- *Scheduled for later phases:* risk scoring (`risk_engine`), route safety recommendations (`recommendations`), departure optimization / simulations (`simulations`), and interactive map visualization (Phase 6).

---

## Technology Stack

### Frontend
- React.js (`^19.1.0`)
- Vite (`^6.3.5`)
- JavaScript (ES Modules)
- Tailwind CSS (`@tailwindcss/vite`)

### Backend
- Python (`3.11+`)
- Django (`5.2.x`)
- Django REST Framework (`3.18.x`)
- `django-cors-headers`
- `python-dotenv`
- `requests` (`2.32.3`)
- `psycopg2-binary` (PostgreSQL adapter)

### Database
- PostgreSQL-ready configuration via environment variables
- SQLite (`db.sqlite3`) default for local development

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
CORS_ALLOWED_ORIGINS=http://localhost:5173
DB_ENGINE=sqlite
MAPBOX_ACCESS_TOKEN=your_actual_mapbox_token
```

> **Security Note:** `MAPBOX_ACCESS_TOKEN` is used exclusively on the Django backend and is never exposed to the React frontend or returned in API responses.
> **PostgreSQL:** Set `DB_ENGINE=postgresql` and define `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, and `DB_PORT` in `backend/.env` when connecting to a PostgreSQL database.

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

## Running Tests & Checks

### Backend Tests
```bash
cd backend
python manage.py test
```

### Frontend Lint & Build
```bash
cd frontend
npm run lint
npm run build
```
