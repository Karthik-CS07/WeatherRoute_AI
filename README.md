# WeatherRoute AI

**Intelligent Weather-Aware Truck Routing and Transportation Safety Platform**

## Project Overview

WeatherRoute AI is a full-stack transportation safety platform designed to evaluate weather hazards along commercial truck routes and support safer routing and dispatch decisions.

**Current Scope (Phase 2 – Mapbox Integration & Alternative Route Generation):**
- React.js + Vite + Tailwind CSS frontend with a route-planning form (origin, destination, optional departure date/time), validation, loading/error states, route comparison cards, and live backend connection monitoring.
- Django + Django REST Framework backend integrating **Mapbox Geocoding API v6** and **Mapbox Directions API v5** (`driving` profile, `alternatives=true`, `geometries=geojson`, `overview=full`) exclusively server-side.
- Up to three genuine driving routes returned with GeoJSON LineString geometry, distance, duration, and preliminary ETA calculations.
- *Scheduled for later phases:* interactive map rendering (Phase 6), weather forecasting, checkpoint sampling, risk scoring, route recommendations, and simulations.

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
