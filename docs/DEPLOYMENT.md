# QUIZZHUB — Production Deployment Guide

This guide covers deploying **QUIZZHUB** live with zero code changes:
- **Database:** PostgreSQL 16 (Render PostgreSQL, Neon, or Supabase)
- **Backend API:** FastAPI + APScheduler on **Render** (via [render.yaml](../render.yaml) & [backend/Dockerfile](../backend/Dockerfile))
- **Frontend SPA:** React + Vite on **Vercel** (via [frontend/vercel.json](../frontend/vercel.json))

---

## 1. Deploy Backend + PostgreSQL on Render

### Option A: One-Click Blueprint (`render.yaml`)
1. Push this repository to GitHub (already linked to `QUIZZHUB`).
2. In Render Dashboard, click **New → Blueprint** and select your `QUIZZHUB` repository.
3. Render automatically provisions:
   - `quizzhub-db` (PostgreSQL database)
   - `quizzhub-api` (Dockerized FastAPI service running `alembic upgrade head && uvicorn ...`)
4. Fill in the two synced environment variables prompted by Render:
   - `CORS_ORIGINS`: Your Vercel production URL, e.g. `https://quizzhub.vercel.app`
   - `GEMINI_API_KEY`: Your Google AI Studio Gemini API key *(optional — required only for AI Quiz Generation; kept strictly on the backend)*

### Option B: External Managed PostgreSQL (Neon / Supabase)
Set `DATABASE_URL` in Render to your PostgreSQL connection string (both `postgres://` and `postgresql://` URLs are automatically normalized to `postgresql+psycopg2://` by `backend/app/database.py`).

### Seed Initial Admin Account (First Deploy Only)
In Render's **Shell** tab for `quizzhub-api`, run:
```bash
python -m app.utils.seed
```
> **Important Production Security Step:** Immediately sign in as `admin@quizzhub.edu` and rotate the default seed password, or update your admin account password before sharing your live link publicly.

Verify backend health:
```text
GET https://<your-render-service>.onrender.com/api/v1/health
```
Expected response: `{"status": "ok", "database": "connected", ...}`

---

## 2. Deploy Frontend on Vercel

1. In Vercel Dashboard, click **Add New → Project** and import your `QUIZZHUB` repository.
2. Configure Build Settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add Environment Variables:
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com/api/v1`
   - `VITE_APP_NAME` = `QUIZZHUB`
4. Click **Deploy**.
   - [frontend/vercel.json](../frontend/vercel.json) automatically handles SPA routing rewrites so refreshing `/admin/analytics` or `/student/exam/:id` never returns a 404.
5. Copy your final Vercel domain (e.g. `https://quizzhub.vercel.app`) back into Render's `CORS_ORIGINS` environment variable and redeploy the backend if changed.

---

## 3. Production Security Checklist

- [ ] `ENVIRONMENT=production` and `DEBUG=false` set on backend.
- [ ] `JWT_SECRET_KEY` is a strong, randomly generated 64-character secret (never default).
- [ ] `GEMINI_API_KEY` exists **only** in backend environment variables (never prefixed with `VITE_`).
- [ ] `CORS_ORIGINS` strictly lists your exact frontend origin(s), never `*`.
- [ ] Default seed admin password rotated immediately after first login.
- [ ] Database SSL enabled (`?sslmode=require` on Neon/Supabase/Render external URLs).
