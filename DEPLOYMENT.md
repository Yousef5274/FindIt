# Deploying FindIt

Everything runs on free plans, and no credit card is needed.

| Part | Where | Vercel project root |
|---|---|---|
| Database | Supabase (PostgreSQL, already set up) | – |
| Backend (Express API) | Vercel, as one serverless function (`backend/api/index.js`) | `backend` |
| Frontend (React + Vite) | Vercel, static site | `frontend` |

Both Vercel projects deploy from this GitHub repository. Every push to `main` redeploys them.

## 1. Database (once)

From `backend/`, with `backend/.env` pointing at Supabase:

```
npm run db:migrate
npm run seed
```

Each migration is safe to run more than once. Uploaded photos and dispute evidence are stored in the
database (`stored_files`, migration 004), because a Vercel function has no lasting disk.

## 2. Backend project on Vercel

1. Go to vercel.com and sign in with GitHub.
2. Choose **Add New > Project**, import the repository, and set **Root Directory** to `backend`.
   Leave **Framework Preset** as **Other**. `backend/vercel.json` sets up the rest.
3. Add these **Environment Variables**:

| Variable | Value |
|---|---|
| `DB_HOST`, `DB_USER`, `DB_PASSWORD` | the same as in `backend/.env` |
| `DB_PORT` | `6543`: Supabase's *transaction pooler*, made for many short-lived functions (Supabase > Connect > Transaction pooler) |
| `DB_NAME` | `postgres` |
| `DB_SSL` | `true` |
| `JWT_SECRET` | a new long random string |
| `DATA_ENCRYPTION_KEY` | **exactly** the value in `backend/.env`. With a different key, hidden details already saved can no longer be read |
| `UNIVERSITY_EMAIL_DOMAIN` | `aiu.edu.eg` |
| `CLIENT_URL` | the frontend address from step 3 (use `http://localhost:5173` until you have it) |
| `CRON_SECRET` | a long random string; Vercel sends it when it calls the daily job route |
| `OCR_ENABLED` | `true` |

4. Choose **Deploy**. Then open `https://<backend>.vercel.app/api/health`.
   It should say `"database": "connected"`.

A long random value can be made with:
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

## 3. Frontend project on Vercel

1. **Add New > Project** again, import the same repository, and set **Root Directory** to `frontend`.
   Vercel detects Vite.
2. Add one environment variable: `VITE_API_URL = https://<backend>.vercel.app/api`
3. Choose **Deploy**. `frontend/vercel.json` sends every path to the React app, so reloading `/desk` works.
4. Put the frontend address (e.g. `https://findit.vercel.app`) into the backend's `CLIENT_URL`, then
   **redeploy the backend** (Deployments > ... > Redeploy), because environment changes apply to new deployments only.

## 4. Check

- Sign in with a demo account (`owner.demo@aiu.edu.eg`, password = `SEED_PASSWORD`).
- Report a found item with a photo, then open it again: the photo shows.
- Sign in as `guard.demo@...` and `supervisor.demo@...`: the desk and analytics pages load.

## How it differs from running a normal server

- **Background jobs** (expiring reports, the 48-hour handover limit, re-matching, chat archiving,
  the daily digest, retention) run **once a day at 04:00 UTC** from Vercel Cron (`GET /api/cron/jobs`,
  protected by `CRON_SECRET`). The free plan allows daily cron jobs only. Locally, `npm run dev`
  still runs them on their own timers (every 15-60 minutes).
- **Uploads:** Vercel accepts at most 4.5 MB per request. The browser shrinks photos (longest side
  1600 px) before sending them, and evidence PDFs are limited to 4 MB.
- **OCR** runs after the response, kept alive with Vercel's `waitUntil`. The first run on a new
  instance downloads its language data (about 10 MB), so serial numbers can take a little longer to appear.
- **First request** after a quiet period can take a few seconds while Vercel starts the function.
