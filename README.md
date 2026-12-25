# QUIZZHUB — AI-Based Quiz Management & Examination System

**Release `v1.0.0`** • Full-Stack Production Application (**18 / 18 Phases Complete**)

A modern, responsive, full-stack online examination and quiz management platform engineered with **React 18**, **FastAPI**, **PostgreSQL 16**, and **Google Gemini AI**.

Designed with a signature **Obsidian & Jade-Amber** editorial UI (Light & Dark modes), strict backend-enforced role-based access control, tamper-resistant server timers, practical exam proctoring, automated evaluation, live notifications, and an exact-state **Suspension → Reapproval → Resume** workflow.

---

## Key Capabilities

### Admin & Examination Control
- **Secure Role-Based Portal:** Admin-provisioned student accounts (no public student signup), JWT authentication, bcrypt hashing, and backend-enforced RBAC.
- **3 Quiz Creation Workflows:**
  1. **Manual Builder:** MCQ, True/False, and Multiple Select questions with marks, ordering, and optional explanations.
  2. **Excel / CSV Import:** Downloadable `.xlsx`/`.csv` sample templates, row/column validation with detailed error reporting (never imports invalid rows silently), and editable preview before saving.
  3. **AI-Assisted Generation:** Powered by Google Gemini (`gemini-3.5-flash-lite`) with strict JSON schema validation, backend-only API key protection, and a mandatory Admin review gate (never auto-published).
- **Configuration, Scheduling & Automation:** Draft / Scheduled / Published / Active / Completed / Expired / Archived lifecycle managed by `APScheduler`, randomization snapshots, negative marking, back-navigation control, and result visibility gating.
- **Live Monitoring & Independent Warnings:** Track active attempts, inspect suspicious browser events (tab switches, fullscreen exits, focus loss, copy/paste attempts), disqualify attempts while preserving audit logs, and issue Low / Medium / High warnings.
- **Suspension & Exact-Point Resume:** Review student reapproval requests with full security history, saved answers, and remaining seconds; approving keeps the timer paused until the student resumes the *exact same attempt* without losing answers, question position, or remaining time.
- **Evaluation, Analytics, Exports & Live Notifications:** Automatic objective grading, quiz/student/question-level item accuracy analytics charts, controlled result release, Excel/CSV exports, and real-time in-app notifications.

### Student Experience
- Distraction-free examination room with question navigation palette, answered/unanswered indicators, and safe submission confirmation.
- **Backend-Controlled Timer:** Validated authoritatively on the server; survives page refreshes, prevents frontend tampering, and auto-submits when time expires.
- **Automatic Answer Saving:** Real-time persistence on option selection with offline retry queue, refresh recovery, and idempotent duplicate-submission protection.
- Transparent dashboard for assigned/upcoming quizzes, released scorecards with explanations, issued warnings (with acknowledgment), reapproval request tracking, and live notifications.

> **Security Transparency Note:** Browser-based proctoring events (tab switches, fullscreen exits, focus loss, copy/paste attempts) are recorded strictly as *indicators of suspicious activity* for human review — not definitive proof of misconduct, and screenshot prevention is never misrepresented as guaranteed.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18 (Vite 6, code-split chunks), Tailwind CSS, React Router v6, Axios, Recharts, Framer Motion, Lucide Icons |
| **Backend** | Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, PyJWT, Bcrypt, APScheduler |
| **Database** | PostgreSQL 16 (Docker Compose locally; Render / Neon / Supabase in production) |
| **AI Service** | Google Gemini API (`google-genai`, `gemini-3.5-flash-lite` Structured JSON Outputs) |
| **File Processing** | Pandas, OpenPyXL |
| **Testing** | Pytest + HTTPX (39 automated unit, integration & end-to-end tests) |

---

## Repository Structure

```text
Quizz/
├── docker-compose.yml       # Local PostgreSQL 16 container (port 5433)
├── render.yaml              # Render Infrastructure-as-Code deployment blueprint
├── docs/
│   ├── ARCHITECTURE.md      # System design, state machines & API map
│   ├── DATABASE_SCHEMA.md   # All 13 normalized PostgreSQL tables & indexes
│   └── DEPLOYMENT.md        # Live deployment guide (Render + Vercel + Managed Postgres)
├── backend/
│   ├── Dockerfile           # Production FastAPI + Alembic container
│   ├── app/                 # Modular routes, services, models, schemas, ai, imports, utils
│   └── tests/               # Full Pytest & E2E integration suite
└── frontend/
    ├── vercel.json          # Vercel SPA rewrite & security headers
    └── src/                 # Obsidian & Jade-Amber React UI
```

---

## Local Development Setup

### 1. Start PostgreSQL (Docker Compose — Port 5433)
```powershell
docker compose up -d
```
*(Mapped to host port `5433` so it never conflicts with any local PostgreSQL service on `5432`.)*

### 2. Run Backend (FastAPI) & Database Migrations
```powershell
cd backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env
alembic upgrade head
python -m app.utils.seed
uvicorn app.main:app --reload --port 8000
```
- Swagger API Docs: `http://127.0.0.1:8000/docs`
- Health Check: `http://127.0.0.1:8000/api/v1/health`

**Default Local Development Seed Accounts:**
- **Admin:** `admin@quizzhub.edu` / `Admin@1234`
- **Sample Students:** `ayesha.khan@quizzhub.edu` & `bilal.ahmed@quizzhub.edu` / `Student@1234`

### 3. Run Frontend (React + Vite)
```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```
- App URL: `http://localhost:5173`

### 4. Run Automated Tests & Production Build
```powershell
# Backend full test suite (unit + integration + E2E)
cd backend
.\venv\Scripts\pytest.exe -v

# Frontend production bundle
cd ..\frontend
npm run build
```

---

## Live Cloud Deployment

Ready for one-click deployment using:
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Complete Render + Vercel + Managed PostgreSQL walkthrough
- [render.yaml](render.yaml) & [backend/Dockerfile](backend/Dockerfile) — Backend + Database container setup
- [frontend/vercel.json](frontend/vercel.json) — Frontend SPA routing & security headers

---

## Development Roadmap (18 / 18 Phases Completed)

- [x] **Phase 1:** Project planning, architecture, design system & repository foundation
- [x] **Phase 2:** Frontend (Vite + React + Tailwind) & Backend (FastAPI + Docker PostgreSQL) setup
- [x] **Phase 3:** PostgreSQL database design (13 normalized tables + Alembic migrations + seed)
- [x] **Phase 4:** Authentication (JWT + password hashing) & Role-Based Access Control
- [x] **Phase 5:** Admin dashboard & Student management
- [x] **Phase 6:** Manual quiz creation (MCQ, True/False, Multiple Select)
- [x] **Phase 7:** Excel/CSV quiz import with template, validation & editable preview
- [x] **Phase 8:** AI-based quiz generation (Gemini Structured Outputs + review gate)
- [x] **Phase 9:** Quiz configuration, assignment, scheduling & automated lifecycle scheduler
- [x] **Phase 10:** Student dashboard & distraction-free quiz interface
- [x] **Phase 11:** Automatic answer saving, backend-controlled timer & safe submission
- [x] **Phase 12:** Quiz security monitoring & suspicious activity tracking
- [x] **Phase 13:** Automatic suspension, reapproval workflow & exact-point resume
- [x] **Phase 14:** Independent admin warning management
- [x] **Phase 15:** Automatic evaluation, result visibility & Excel/CSV export
- [x] **Phase 16:** Analytics & performance reports
- [x] **Phase 17:** Notifications, animations & final UI polish
- [x] **Phase 18:** End-to-end testing, debugging & live deployment preparation
