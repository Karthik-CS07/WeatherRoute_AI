# WeatherRoute AI – Phase 1 Architecture Overview

This document outlines the Phase 1 foundation architecture for **WeatherRoute AI – Intelligent Weather-Aware Truck Routing and Transportation Safety Platform**.

## High-Level System Architecture

- **Frontend (`frontend/`)**: Single-page application built with React.js, Vite, JavaScript, and Tailwind CSS. Communicates with the Django REST backend over HTTP/JSON via a centralized API service layer.
- **Backend (`backend/`)**: Modular Django + Django REST Framework API server configured with CORS and environment-driven database settings (PostgreSQL-ready, defaulting to SQLite for local Phase 1 development).

## Backend Domain Modules (Phase 1 Scaffolding)

The Django backend is structured into dedicated domain apps under `backend/`:

- `config`: Project settings, root URL routing, ASGI/WSGI entrypoints, and health-check endpoint (`GET /api/health/`).
- `routing`: Placeholder module for future truck route planning and geometry handling.
- `weather`: Placeholder module for future weather data ingestion and forecasting.
- `risk_engine`: Placeholder module for future route weather risk scoring.
- `recommendations`: Placeholder module for future route/schedule safety recommendations.
- `simulations`: Placeholder module for future route/weather scenario simulations.

> **Note:** Phase 1 establishes project scaffolding, environment configuration, and verified frontend-backend connectivity only. Domain business logic and third-party API integrations belong to later phases.
