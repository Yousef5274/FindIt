# Deploying FindIt

| Part | Where | Cost |
|---|---|---|
| Database | Supabase (PostgreSQL, already set up) | free |
| Backend (Express API) | Render web service, from `render.yaml` | free |
| Frontend (React + Vite) | Vercel, from the `frontend` folder | free |

Render and Vercel both deploy from the GitHub repository, so push the code to GitHub first.
After that, every push to `main` redeploys both automatically.

## 1. Database (once)

From `backend/`, with `backend/.env` pointing at Supabase:

```
npm run db:migrate
npm run seed
```

Each migration is safe to run more than once. Migration 004 adds `stored_files`: uploaded photos and
dispute evidence are kept in the database, because Render's free servers lose their disk on every
restart and redeploy.

## 2. Backend on Render

1. Go to render.com and sign in with GitHub.
2. Choose **New > Blueprint** and pick the repository. Render reads `render.yaml`.
3. Fill in the values it asks for:

| Variable | Value |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` | the same as in `backend/.env` (Supabase > Connect > **Session pooler**) |
| `DATA_ENCRYPTION_KEY` | **exactly** the value in `backend/.env`. With a different key, hidden details already saved can no longer be read |
| `CLIENT_URL` | your Vercel address, e.g. `https://findit.vercel.app`. Use a placeholder until step 3, then come back and set it |

4. Choose **Apply**. When the deploy is live, open `https://<service>.onrender.com/api/health`.
   It should say `"database": "connected"`.

If the service stops at start-up, its log names the missing variable.

## 3. Frontend on Vercel

1. Go to vercel.com and sign in with GitHub.
2. Choose **Add New > Project** and import the repository.
3. Set **Root Directory** to `frontend`. Vercel detects Vite.
4. Add one environment variable:
   `VITE_API_URL = https://<service>.onrender.com/api`
5. Choose **Deploy**. `frontend/vercel.json` sends every path to the React app, so reloading `/desk` or
   `/reports/...` works.
6. Copy the Vercel address into Render's `CLIENT_URL`. Render redeploys on its own.

## 4. Check

- Sign in with a demo account (`owner.demo@aiu.edu.eg`, password = `SEED_PASSWORD`).
- Report a found item with a photo, then open it again: the photo shows.
- Sign in as `guard.demo@...` and `supervisor.demo@...`: the desk and analytics pages load.

## Good to know

- **Cold starts:** Render's free plan sleeps after 15 minutes without traffic. The first request after
  that takes about a minute. Open `/api/health` a minute before a demo.
- **Background jobs** (expiring reports, the 48-hour handover limit, re-matching, retention) run inside
  the server, so they only run while it is awake. Each job catches up on its next run.
- **OCR** (reading serial numbers) uses about 210 MB at peak, which fits the 512 MB free plan.
  Set `OCR_ENABLED=false` on Render to turn it off.
- **Storage:** Supabase's free database holds 500 MB. One report photo takes about 100–300 KB
  (a public copy plus the original).
