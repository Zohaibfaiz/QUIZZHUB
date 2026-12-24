# PostgreSQL Database Schema Reference (13 Normalized Tables)

All tables are defined in SQLAlchemy 2.0 ORM (`backend/app/models/`) and versioned through **Alembic** (`backend/alembic/`).

| # | Table | Purpose | Key Constraints & Indexes |
|---|---|---|---|
| 1 | `users` | Admin & Student credentials, RBAC role, active flag | `UNIQUE(email)`, `CHECK(role IN ('admin','student'))`, `IX(role)` |
| 2 | `student_profiles` | Student academic metadata (1-to-1 with `users`) | `UNIQUE(user_id)`, `UNIQUE(registration_number)`, `FK users.id ON DELETE CASCADE` |
| 3 | `quizzes` | Quiz config, timing, randomization, negative marking, security rules, lifecycle status | `CHECK(status ...)`, `CHECK(duration_minutes > 0)`, `CHECK(max_attempts >= 1)`, `IX(status, start_time, end_time)` |
| 4 | `questions` | Questions (`mcq`, `true_false`, `multi_select`) with source (`manual`, `import`, `ai`) | `CHECK(marks > 0)`, `IX(quiz_id, order_index)` |
| 5 | `question_options` | Answer options with `is_correct` (never sent to active student clients) | `IX(question_id, order_index)` |
| 6 | `quiz_assignments` | Explicit student assignments per quiz | `UNIQUE(quiz_id, student_id)` |
| 7 | `quiz_attempts` | Stateful exam session preserving server timer (`remaining_seconds`, `last_resumed_at`, `paused_at`), `current_question_index`, deterministic `question_order`/`option_order_map`, and suspension state | `UNIQUE(quiz_id, student_id, attempt_number)`, `CHECK(remaining_seconds >= 0)`, `IX(quiz_id, status)`, `IX(student_id, status)` |
| 8 | `student_answers` | Auto-saved answer per question per attempt (supports MCQ, T/F, Multi-Select via JSON option IDs) | `UNIQUE(attempt_id, question_id)` |
| 9 | `security_events` | Proctoring indicators (tab switch, fullscreen exit, focus loss, copy/paste) | `IX(attempt_id, created_at)` |
| 10 | `reapproval_requests` | Student reapproval requests after suspension + admin decision | `CHECK(status IN ('pending','approved','rejected'))`, `IX(status, created_at)` |
| 11 | `warnings` | Manual and automated warnings with severity (`low`, `medium`, `high`) | `CHECK(severity IN ('low','medium','high'))`, `IX(student_id, created_at)` |
| 12 | `quiz_results` | Auto-evaluated attempt summary (counts, marks, percentage, pass/fail) | `UNIQUE(attempt_id)`, `IX(quiz_id, student_id)` |
| 13 | `notifications` | Real-time admin & student notifications | `IX(user_id, is_read, created_at)` |
