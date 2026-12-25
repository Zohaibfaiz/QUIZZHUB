# QUIZZHUB — Production Deployment Guide

## Recommended Path: 100% Free Full-Stack on Vercel + Neon (Zero Credit Card)

Deploy **both** the React Vite frontend AND the FastAPI Python backend inside a single free Vercel project connected to your permanent free Neon PostgreSQL 16 database:

### 1. Create a Free PostgreSQL 16 Database on Neon
1. Sign in at [https://neon.tech](https://neon.tech) with GitHub and create a project (region: **AWS Asia Pacific 1 — Singapore**).
2. Click **Connect** and copy the PostgreSQL connection string (`postgresql://...neon.tech/neondb?sslmode=require`).

### 2. Deploy Full-Stack QUIZZHUB on Vercel
1. Sign in at [https://vercel.com](https://vercel.com) with GitHub → **Add New → Project** → Import `Zohaibfaiz/QUIZZHUB`.
2. Leave **Root Directory** at the repository root (`.`) — the root [vercel.json](../vercel.json) automatically:
   - Builds the React SPA (`cd frontend && npm install && npm run build`) into `frontend/dist`.
   - Deploys the FastAPI backend via [api/index.py](../api/index.py) + root [requirements.txt](../requirements.txt).
   - Routes `/api/*`, `/docs`, `/openapi.json` to FastAPI and all other paths to the React SPA (zero CORS headaches because frontend & backend share one origin!).
   - Automatically bootstraps all 13 PostgreSQL tables and seeds the initial Admin + sample Students on first cold start if the database is empty.
3. Add these **Environment Variables** in Vercel Project Settings:
   - `ENVIRONMENT` = `production`
   - `DEBUG` = `false`
   - `DATABASE_URL` = *(your Neon PostgreSQL URL ending in `?sslmode=require`)*
   - `JWT_SECRET_KEY` = *(strong random 48+ character secret)*
   - `ACCESS_TOKEN_EXPIRE_MINUTES` = `60`
   - `GEMINI_API_KEY` = *(your Google AI Studio Gemini API key — backend-only)*
   - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
   - *(Optional)* `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` to customize your initial Admin credentials.
4. Click **Deploy**!
5. Verify live health at `https://<your-vercel-domain>/api/v1/health` and open `https://<your-vercel-domain>` to sign in.

---

## Alternative Path: Render (Docker Backend) + Vercel (Frontend)

For dedicated always-on background APScheduler workers:
- **Backend:** Deploy [backend/Dockerfile](../backend/Dockerfile) via [render.yaml](../render.yaml) on Render (`Root Directory: backend`, `Runtime: Docker`).
- **Frontend:** Deploy `frontend/` separately on Vercel with `VITE_API_BASE_URL=https://<your-render-url>/api/v1` and set `CORS_ORIGINS=https://<your-vercel-domain>` on Render.

---

## Production Security Checklist
- [ ] `ENVIRONMENT=production` and `DEBUG=false` set.
- [ ] `JWT_SECRET_KEY` is a unique strong random secret (never default).
- [ ] `GEMINI_API_KEY` is strictly a backend env var (never prefixed with `VITE_`).
- [ ] Default seed admin password rotated immediately after first login.
