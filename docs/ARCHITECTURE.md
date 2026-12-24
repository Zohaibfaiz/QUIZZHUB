# System Architecture — AI-Based Quiz Management & Examination System

This document serves as the single source of truth for system architecture, database design, core state machines, security rules, API boundaries, and deployment topology.

---

## 1. High-Level System Topology

```mermaid
flowchart LR
    subgraph Client ["Frontend (React 18 + Vite + Tailwind + Framer Motion)"]
        ADMIN_UI["Admin Portal"]
        STUDENT_UI["Student Portal & Exam Room"]
    end

    subgraph Server ["Backend (FastAPI + SQLAlchemy 2.0)"]
        ROUTES["REST API Routers (/api/v1/...)"]
        AUTH["JWT & RBAC Guards"]
        SERVICES["Domain Services & DB Transactions"]
        SCHED["APScheduler Automation Worker"]
        AI_MOD["Gemini AI Module (Structured Output)"]
        IO_MOD["Excel / CSV Engine (Pandas + OpenPyXL)"]
    end

    subgraph External ["Data & External Services"]
        PG[("PostgreSQL 16")]
        GEMINI["Google Gemini API (gemini-2.5-flash)"]
    end

    ADMIN_UI -->|"HTTPS + Bearer JWT"| ROUTES
    STUDENT_UI -->|"HTTPS + Bearer JWT"| ROUTES
    ROUTES --> AUTH --> SERVICES
    SERVICES --> PG
    SERVICES --> AI_MOD --> GEMINI
    SERVICES --> IO_MOD
    SCHED -->|"Lifecycle Transitions & Timeout Auto-Submit"| PG
```

---

## 2. Backend Module Boundaries

Business logic is strictly separated from routing and persistence (`main.py` only wires the application, middleware, lifespan scheduler, and routers):

```text
backend/app/
├── main.py              # FastAPI app factory, CORS, lifespan hooks, router mount
├── config.py            # Environment settings via pydantic-settings
├── database.py          # SQLAlchemy engine, session factory, declarative Base
├── models/              # 13 SQLAlchemy ORM tables with FKs, indexes & constraints
├── schemas/             # Pydantic v2 input/output contracts
├── dependencies/        # get_db, get_current_user, require_admin, require_student
├── routes/              # Thin HTTP controllers grouped by domain
├── services/            # Transactional business logic (quiz, timer, evaluation, suspension, resume, analytics)
├── ai/                  # Gemini API client, prompt templates, strict response validation
├── imports/             # Sample template generator, Excel/CSV validator, result exporter
└── utils/               # Password hashing, JWT encode/decode, structured logging, pagination
```

---

## 3. Normalized PostgreSQL Schema (13 Tables)

```mermaid
erDiagram
    users ||--o| student_profiles : "has (when role=student)"
    users ||--o{ quizzes : "created_by (admin)"
    quizzes ||--o{ questions : "contains"
    questions ||--o{ question_options : "has"
    quizzes ||--o{ quiz_assignments : "assigned via"
    users ||--o{ quiz_assignments : "assigned student"
    quizzes ||--o{ quiz_attempts : "attempted in"
    users ||--o{ quiz_attempts : "student"
    quiz_attempts ||--o{ student_answers : "stores"
    questions ||--o{ student_answers : "answered for"
    quiz_attempts ||--o{ security_events : "logs"
    quiz_attempts ||--o{ reapproval_requests : "requests"
    quiz_attempts ||--o{ warnings : "receives"
    users ||--o{ warnings : "student / admin"
    quiz_attempts ||--o| quiz_results : "evaluated to"
    users ||--o{ notifications : "receives"
```

### Transactional Boundaries (ACID Guarantees)
Database transactions (`with db.begin():` / atomic commit-or-rollback) are enforced on:
1. **Student Creation:** Inserting into `users` + `student_profiles` atomically.
2. **Question Import / AI Save:** Bulk inserting validated `questions` + `question_options` + updating quiz total marks.
3. **Auto-Save Answer:** Upserting `student_answers` + updating `quiz_attempts.current_question_index` after verifying attempt is `in_progress` and time remains.
4. **Automatic Suspension:** Freezing `quiz_attempts` (`status='suspended'`, exact `remaining_seconds`, `paused_at`, `suspension_reason`) + recording `security_events` + creating student & admin `notifications`.
5. **Reapproval Decision:** Updating `reapproval_requests` + transitioning `quiz_attempts` (`approved_to_resume` or `disqualified`) + optional `warnings` record + student `notifications`.
6. **Quiz Submission & Evaluation:** Idempotent row lock (`SELECT ... FOR UPDATE`) preventing duplicate submissions, setting `status='submitted'`, computing `quiz_results` atomically.

---

## 4. Core State Machines

### A. Quiz Lifecycle
```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> scheduled : Publish (start_time in future)
    draft --> active : Publish (start_time reached or immediate)
    scheduled --> active : Scheduler (now >= start_time)
    active --> completed : All attempts done / manual close
    active --> expired : Scheduler (now >= end_time)
    completed --> archived : Admin archives
    expired --> archived : Admin archives
```

### B. Attempt, Suspension & Exact-Point Resume Flow
```mermaid
stateDiagram-v2
    [*] --> in_progress : Student starts attempt
    in_progress --> suspended : Suspicious threshold reached (timer paused, remaining_seconds saved)
    suspended --> approved_to_resume : Admin approves reapproval (timer STAYS paused)
    approved_to_resume --> in_progress : Student clicks Resume (same Attempt ID, answers, question index & remaining time)
    suspended --> disqualified : Admin rejects & disqualifies
    in_progress --> submitted : Manual submit OR backend timer expiry (auto-submit)
```

### Backend-Owned Timer Calculation Rule
- When an attempt starts: `remaining_seconds = quiz.duration_minutes * 60`, `last_resumed_at = NOW()`.
- On every heartbeat, answer save, or fetch while `status == 'in_progress'`:
  - `elapsed = floor(NOW() - last_resumed_at)`
  - `effective_remaining = max(0, remaining_seconds - elapsed)`
  - If `effective_remaining == 0`: backend immediately locks and auto-submits the attempt.
- On **Suspension**:
  - `remaining_seconds = effective_remaining` (frozen in DB)
  - `paused_at = NOW()`, `last_resumed_at = NULL`, `status = 'suspended'`.
- On **Admin Approval**:
  - `status = 'approved_to_resume'` — timer stays frozen (`last_resumed_at` remains `NULL`).
- On **Student Click Resume**:
  - `status = 'in_progress'`, `last_resumed_at = NOW()` — countdown resumes from exact frozen `remaining_seconds`, restoring exact `current_question_index` and all `student_answers`.

---

## 5. Planned REST API Surface (`/api/v1`)

| Prefix | Responsibilities |
|---|---|
| `/api/v1/health` | Service & PostgreSQL liveness checks |
| `/api/v1/auth` | Login (Admin/Student), current user profile, token refresh/logout |
| `/api/v1/admin/dashboard` | KPI stats, recent activity, active exams, alert feeds |
| `/api/v1/admin/students` | CRUD students, activate/deactivate, search/filter, individual quiz history |
| `/api/v1/admin/quizzes` | CRUD quizzes, config, questions CRUD/reorder, publish/archive, assignments |
| `/api/v1/admin/imports` | Download Excel/CSV template, validate & preview upload, commit valid questions |
| `/api/v1/admin/ai` | Generate structured questions via Gemini, return editable preview (never auto-publish) |
| `/api/v1/admin/monitoring` | Live attempts, security events feed, manual disqualify/resume |
| `/api/v1/admin/reapprovals` | List pending/all requests, inspect attempt state, approve/reject + optional warning |
| `/api/v1/admin/warnings` | Issue manual warnings, list warning history |
| `/api/v1/admin/results` | View/filter results, release/hide toggle, export `.xlsx`/`.csv` |
| `/api/v1/admin/analytics` | Quiz-wise, student-wise, question-wise & security analytics |
| `/api/v1/student/dashboard` | Assigned, upcoming, active quizzes, history, warnings, reapproval status |
| `/api/v1/student/attempts` | Start/resume attempt, sync timer, auto-save answer, log security event, submit, request reapproval |
| `/api/v1/student/results` | View released results only (403 if unreleased) |
| `/api/v1/notifications` | Fetch & mark read for current user |

---

## 6. Visual Design System ("Obsidian & Jade-Amber")

- **Sidebar & Navigation Chrome:** Obsidian Teal `#0D1B1E`, elevated surface `#14262A`, borders `#1F383D`.
- **Workspace Canvas (Light Default):** Warm Alabaster `#F6F4EF`, cards `#FFFFFF`, warm borders `#E5E0D8`, primary ink `#11181C`.
- **Dark Mode:** Obsidian `#0A1113`, cards `#121E22`, borders `#203238`.
- **Brand Accents:** Primary Jade `#0F766E` / Emerald `#10B981`; AI & Caution Amber `#D97706` / `#F59E0B`; Danger Crimson `#E11D48`.
- **Typography:** `Plus Jakarta Sans` (headings), `Inter` (body/questions), `JetBrains Mono` (timers, marks, registration IDs with `tabular-nums`).

---

## 7. Security & Honesty Principles

1. All secrets (`JWT_SECRET_KEY`, `DATABASE_URL`, `GEMINI_API_KEY`) live strictly in backend `.env` and are never shipped to React.
2. Authorization is enforced via FastAPI dependencies on every protected route (never UI-only).
3. Correct answer flags (`is_correct`) are stripped from all student-facing exam schemas until results are officially released.
4. Proctoring logs document suspicious browser events (tab switch, focus loss, fullscreen exit, copy/paste attempts) for admin review; the app never claims guaranteed screenshot blocking or automated guilt determination.

---

## 8. Live Deployment Readiness Plan

- **Database:** Local PostgreSQL 16 via `docker-compose.yml` → Production Managed PostgreSQL (Neon / Supabase / Render) by updating `DATABASE_URL` and running `alembic upgrade head`.
- **Backend:** Deployable to Render / Railway / Fly.io using Uvicorn/Gunicorn with environment variables.
- **Frontend:** Deployable to Vercel / Netlify with `VITE_API_BASE_URL` pointing to the live FastAPI URL.
