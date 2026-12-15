# WeatherRoute AI

**Intelligent Weather-Aware Truck Routing and Transportation Safety Platform**

## Project Overview

WeatherRoute AI is a full-stack transportation safety platform designed to evaluate weather hazards along commercial truck routes and support safer routing and dispatch decisions.

**Current Scope (Phase 1 – Project Setup and Architecture):**
- React.js + Vite + Tailwind CSS frontend with a clean dashboard shell, API service module, and live backend connection indicator.
- Django + Django REST Framework backend with modular domain applications, environment-driven configuration, CORS support, PostgreSQL-ready database settings (with SQLite local fallback), and a health-check endpoint.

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
```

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

## Health Endpoint Details

- **Method & Path:** `GET /api/health/`
- **Full Local URL:** `http://127.0.0.1:8000/api/health/`
- **Success Response (`200 OK`):**
```json
{
  "status": "success",
  "message": "WeatherRoute AI backend is running"
}
```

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
