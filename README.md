# NexQ — AI-Powered Smart Business Experience Platform

> **Discover · Navigate · Queue · Experience**

NexQ is an evolution of **DigitalQ** into a full-stack, zero-hardware smart queueing and business experience platform. It combines **PostgreSQL + PostGIS** geospatial crowd discovery, **1-click remote & walk-in QR queueing** (`/join/:storeId`), **cryptographically signed single-use QR check-ins** (`HMAC-SHA256`), **multi-counter staff operations** (`FOR UPDATE SKIP LOCKED`), a **full-screen Lobby TV board** (`/tv/:storeId`), **WebSocket real-time streaming with exponential backoff & polling fallback**, **PWA installability**, **gamified rewards & 5-star reviews**, **EN / HI / TE trilingual localization**, and **100% local Scikit-Learn wait-time regression** with monthly owner retraining.

---

## Architecture Summary

- **Client / Frontend (`frontend/`):** React 19 + TypeScript + Vite 6, `react-router-dom` SPA routing, `vite-plugin-pwa`, Light/Dark semantic design system, `react-leaflet` + OpenStreetMap, `qrcode.react`, `html5-qrcode`, Web Audio API chimes, `react-i18next` (`EN`, `HI`, `TE`).
- **API & Real-Time Layer (`backend/`):** Python FastAPI + Uvicorn, async `psycopg` v3 + `psycopg_pool` (with Supabase IPv4 pooler compatibility), Argon2id password hashing (`pwdlib`), PyJWT RBAC (`CUSTOMER`, `STAFF`, `OWNER`, `ADMIN`, plus scoped single-ticket `GUEST_TICKET` tokens), WebSockets & SSE.
- **Modular Backend Domains:** `auth`, `discovery`, `businesses` (onboarding, settings, thresholds, admin moderation), `queue`, `appointments` (atomic slot locking), `qr_checkin`, `counter_staff`, `rewards_feedback`, `ml_engine`, `notifications` (WS/SSE + Web Push subscription store).
- **Local ML Tier (`models/`, `scripts/train_baseline_models.py`):** Per-queue `Ridge`, `RandomForestRegressor`, and `GradientBoostingRegressor` artifacts (`.joblib`), explicit `prediction_source` flag (`"ml"` vs. `"cold_start_heuristic"`), `< 5 ms` cached CPU inference, and strict MAE no-regression retraining guard.
- **Persistence (`db/schema.sql`):** PostgreSQL 18 + PostGIS 3.6 (`GEOGRAPHY(Point, 4326)`, GIST spatial index, `ST_DWithin`).

---

## Local Setup (Docker & Manual)

### 1. Prerequisites
- Docker Desktop (running)
- Python 3.11+
- Node.js 20+ & npm

### 2. Quick Start with Docker (Database Only — Recommended for Dev)
```bash
cp .env.example .env
docker compose up -d
```
Wait for PostgreSQL + PostGIS to report `healthy` (host port `5433`).

To run the **entire stack** in Docker (`db` + `backend` + `frontend`):
```bash
docker compose --profile full up --build -d
```

### 3. Manual Backend Setup & Baseline ML Models
```bash
python -m venv backend/.venv
# macOS/Linux: source backend/.venv/bin/activate
# Windows PowerShell: backend\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
python scripts/seed.py --reset
python scripts/train_baseline_models.py
```
Start FastAPI:
```bash
cd backend
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
*(Windows note: psycopg async requires `asyncio.SelectorEventLoop`.)*

### 4. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** (Vite proxies `/api` HTTP + WS to `127.0.0.1:8000`).

---

## Required Environment Variables

| Variable | Service | Description |
| --- | --- | --- |
| `DATABASE_URL` | Backend | PostgreSQL + PostGIS connection string |
| `DB_POOL_MIN_SIZE` / `DB_POOL_MAX_SIZE` | Backend | Async pool bounds (use `1` / `10` on Render free tier) |
| `SECRET_KEY` | Backend | Secret for PyJWT & HMAC-SHA256 QR pass signing |
| `JWT_ALGORITHM` / `JWT_EXPIRE_MINUTES` | Backend | JWT settings (default `HS256`, `1440`) |
| `QR_EXPIRY_MINUTES` | Backend | Single-use QR expiry window (default `120`) |
| `CORS_ORIGINS` | Backend | Comma-separated allowed frontend origins |
| `ADMIN_EMAILS` | Backend | Comma-separated emails permitted on `/admin` |
| `MODELS_DIR` | Backend | Path to serialized `.joblib` models (default `/app/models`) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Backend | Optional Web Push VAPID keys (leave empty for stub mode) |
| `VITE_API_BASE_URL` | Frontend | Backend base URL (public; empty uses same-origin proxy) |
| `VITE_WS_BASE_URL` | Frontend | WebSocket base URL (`wss://...` in production) |

---

## Demo Seed Credentials

All demo accounts share password: **`Password123!`**

| Role | Email | Notes |
| --- | --- | --- |
| **Customer (EN)** | `customer@nexq.app` | Loyalty points, streaks, unlocked badges |
| **Customer (TE)** | `priya@nexq.app` | Telugu UI default |
| **Customer (HI)** | `rahul@nexq.app` | Hindi UI default |
| **Staff (Hospital)** | `staff@nexq.app` | Apollo Care Clinic counter portal & QR scanner |
| **Staff (Bank / Retail / Tech)** | `staff.bank@nexq.app`, `staff.retail@nexq.app`, `staff.tech@nexq.app` | Venue-scoped staff portals |
| **Owner & Admin** | `owner@nexq.app` | Owner dashboard, ML retraining, QR posters, `/admin` moderation |

---

## Key Routes

- **`/`** — Discovery Map (full-viewport PostGIS + Leaflet, crowd pills, search & category chips)
- **`/store/:id`** — Store details, services, appointments & Priority Pass sandbox checkout
- **`/join/:storeId`** — Frictionless walk-in QR onboarding (no login required, scoped single-ticket token)
- **`/ticket/:id`** — Live digital boarding pass, HMAC-SHA256 QR, chimes & background alert banner
- **`/tv/:storeId`** — Zero-scroll multi-queue waiting-room TV display (zero PII)
- **`/rewards`** — Loyalty points, streaks, badges & 5-star reviews
- **`/staff`** — High-contrast counter operator controls, camera/manual QR scanner & printable posters
- **`/owner`** — 6-tab Owner dashboard (Overview, Services & Counters, Staff Accounts, Hours & Thresholds, ML Model, QR Posters)
- **`/admin`** — Platform admin store approval, verification & suspension

---

## Testing & Verification

```bash
# Backend integration, security, RBAC & concurrency suite
cd backend && pytest -v

# Frontend TypeScript check + Vite production + PWA build
cd frontend && npm run build
```

---

## Key Benchmark Metrics (`benchmarks/BENCHMARK_REPORT.md`)

Evaluated across **31 queues**, **29 Hyderabad venues**, **25 sectors**, and **1,550 seeded logs** (plus scaling ablation up to 1,000 logs/queue):

| Metric | Value |
| --- | ---: |
| **ML Inference Latency (`GradientBoostingRegressor`, p99)** | `0.1601 ms` |
| **ML Inference Latency (`Ridge`, p99)** | `0.1949 ms` |
| **ML Inference Latency (`AllDeployedModelsCombined`, p50)** | `0.1541 ms` |
| **PostGIS `ST_DWithin` Discovery (`15 km`, p50)** | `2.7752 ms` |
| **PostGIS `ST_DWithin` Discovery (`30 km`, filtered, p50)** | `1.2378 ms` |
| **HMAC-SHA256 QR Sign / Verify (p99)** | `0.0042 ms` / `0.0034 ms` |
| **Scaling Ablation @ 1,000 logs/queue (`GradientBoostingRegressor` MAE)** | `3.4878 min` (`R² = 0.9855`, `-50.32%` vs. Static) |
| **No-Regression Guard (60 noisy logs injected)** | Existing model preserved (`deployed = False`) |

---

## Documentation

- **API, Event & Security Contracts:** [`docs/CONTRACTS.md`](docs/CONTRACTS.md)
- **Benchmark Report:** [`benchmarks/BENCHMARK_REPORT.md`](benchmarks/BENCHMARK_REPORT.md)
- **Internal Build Notes:** [`docs/internal/`](docs/internal/)
- **Architecture & UML Diagrams:** [`diagrams/`](diagrams/)
