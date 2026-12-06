# Estonia Slot Finder — Full-Stack Working Prototype

Built following the **30-Step Procedure** (`HTML Prototypes → React + Vite + TS Frontend → Node.js + Express Backend → PostgreSQL Database → Monitoring Engine → Telegram & Email Notifications → Testing → Deployment`).

## Architecture & Development Sequence

1. **HTML Prototypes → React + Vite + TS (`frontend/`)**:
   - Retains the enhanced dark-theme master UI (`#0a0a0c` canvas, `#141418`/`#1c1c22` glass cards), Phase 0 Discovery Gate modal, anti-throttle cadence + `±20%` jitter, HTTP 429 exponential backoff + circuit breaker, SHA-256 event deduplication, guided manual observation modal, privacy-first checklist, and JSON/CSV audit export.
2. **Node.js + Express Backend (`backend/`)**:
   - REST APIs for Auth, Monitoring Profiles, Diplomatic Representations/Providers, Monitoring Scheduler Controls (`start`, `pause`, `stop`, `simulate`), Observations, Alerts, and Audit Logs.
   - Built-in monitoring scheduler with `node-cron` / interval loop, HTTP 429 exponential backoff, consecutive-error circuit breaker, SHA-256 fingerprinting, and Telegram Bot API + SMTP Email alert dispatcher.
3. **PostgreSQL Database (`database/schema.sql`)**:
   - Production-ready relational schema (`users`, `monitoring_profiles`, `observations`, `availability_events`, `notifications`, `audit_events`) with automatic in-memory fallback in the backend so you can run immediately even before provisioning PostgreSQL.

## Quick Start (Local Development)

### 1. Database (PostgreSQL)
```bash
createdb estonia_slot_finder
psql -d estonia_slot_finder -f database/schema.sql
```
*(Note: If PostgreSQL is not running locally, the Express server automatically falls back to an in-memory store so every API and UI feature works out of the box.)*

### 2. Backend (Node.js + Express + TypeScript)
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Runs on `http://localhost:4000`.

### 3. Frontend (React + TypeScript + Vite + Tailwind CSS)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Runs on `http://localhost:5173`.
