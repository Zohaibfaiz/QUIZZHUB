# QUIZZHUB — AI-Based Quiz Management & Examination System

A production-ready, full-stack online examination and quiz management platform engineered with **React**, **FastAPI**, **PostgreSQL**, and **Google Gemini AI**.

Designed with a distinctive **Obsidian & Jade-Amber** editorial UI, strict backend-enforced role-based access control, tamper-resistant server timers, practical exam monitoring, and an exact-state **Suspension → Reapproval → Resume** workflow.

---

## Key Capabilities

### Admin & Examination Control
- **Secure Role-Based Portal:** Admin-provisioned student accounts (no public student signup), JWT authentication, and backend-enforced RBAC.
- **3 Quiz Creation Workflows:**
  1. **Manual Builder:** MCQ, True/False, and Multiple Select questions with marks, ordering, and optional explanations.
  2. **Excel / CSV Import:** Downloadable sample template, row/column validation with clear error reports, and editable preview before saving.
  3. **AI-Assisted Generation:** Powered by Google Gemini (`gemini-2.5-flash`) with strict JSON schema validation and mandatory Admin review before saving or publishing.
- **Configuration, Scheduling & Automation:** Draft/Scheduled/Published/Active/Completed/Expired/Archived lifecycle with automated background transitions, randomization, negative marking, back-navigation toggle, and result visibility control.
- **Live Monitoring & Warnings:** View active exam attempts, suspicious activity logs (tab switches, fullscreen exits, focus loss, copy/paste attempts), and issue manual or rule-based warnings (Low / Medium / High).
- **Suspension & Exact-Point Resume:** Review student reapproval requests with full activity history, saved answers, and remaining time; approving resumes the *exact same attempt* without resetting answers, position, or remaining seconds.
- **Evaluation, Analytics & Exports:** Automatic objective grading, quiz/student/question-wise analytics charts, controlled result release, and Excel/CSV exports.

### Student Experience
- Distraction-free examination interface with question palette, answered/unanswered indicators, and confirmation safeguards.
- **Backend-Controlled Timer:** Survives page refreshes and prevents client-side time tampering; auto-submits when time expires.
- **Automatic Answer Saving:** Real-time persistence on option selection with refresh recovery and duplicate-submission protection.
- Transparent access to assigned/upcoming quizzes, released results, issued warnings, and reapproval request tracking.

> **Security Transparency Note:** Browser-based proctoring events (tab switches, fullscreen exits, focus loss, copy/paste attempts) are recorded strictly as *indicators of suspicious activity* for human review — not definitive proof of misconduct, and screenshot prevention is never misrepresented as guaranteed.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18 (Vite), Tailwind CSS, React Router v6, Axios, Recharts, Framer Motion, Lucide Icons |
| **Backend** | Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, APScheduler |
| **Database** | PostgreSQL 16 (Docker Compose locally; Neon / Supabase / Render for live deployment) |
| **AI Service** | Google Gemini API (`google-genai`, `gemini-2.5-flash` with Structured JSON Outputs) |
| **File Processing** | Pandas, OpenPyXL |
| **Testing** | Pytest, HTTPX |

---

## Repository Structure

```text
Quizz/
├── docker-compose.yml       # Local PostgreSQL 16 container (port 5433)
├── docs/
│   └── ARCHITECTURE.md      # System design, 13-table schema, state machines & API map
├── backend/                 # Modular FastAPI application (app/, tests/, requirements.txt)
└── frontend/                # React + Vite + Tailwind Obsidian & Jade-Amber UI
```

## Local Development Setup

### 1. Start PostgreSQL (Docker Compose — Port 5433)
```powershell
docker compose up -d
```
*(Uses port `5433` on the host so it never conflicts with any local PostgreSQL installation on port `5432`.)*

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
API docs: `http://127.0.0.1:8000/docs` • Health check: `http://127.0.0.1:8000/api/v1/health`

**Default Seed Accounts (Local Development Only):**
- **Admin:** `admin@quizzhub.edu` / `Admin@1234`
- **Sample Students:** `ayesha.khan@quizzhub.edu` & `bilal.ahmed@quizzhub.edu` / `Student@1234`

### 3. Run Frontend (React + Vite)
```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```
App URL: `http://localhost:5173`

For full architecture diagrams, database relationships, state machines, and deployment architecture, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Development Roadmap (18 Phases)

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
- [ ] **Phase 14:** Independent admin warning management
- [ ] **Phase 15:** Automatic evaluation, result visibility & Excel/CSV export
- [ ] **Phase 16:** Analytics & performance reports
- [ ] **Phase 17:** Notifications, animations & final UI polish
- [ ] **Phase 18:** End-to-end testing, debugging & live deployment preparation
