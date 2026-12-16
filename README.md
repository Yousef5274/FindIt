# FindIt — Sherlock Campus

A smart lost-and-found system for Alamein International University (CSE251 project).

Students report lost or found items. Matching by photo and text alerts owners automatically.
A claimant proves ownership by describing a hidden detail, and the item changes hands
by scanning QR codes at the security desk or a CCTV safe zone.

**Live demo:** https://findit-campus-sandy.vercel.app · **API:** https://findit-api-omega.vercel.app/api/health
(Free Vercel plan: the first request after a quiet period can take a few seconds.)

**Clickable UI prototype:** https://claude.ai/artifact/7PANgFJNhHubSSnL7UaSuD
(11 screens for the student, security officer and supervisor flows. Press Play on "1 · Sign in" and click through.)

## What each user can do

| Student | Security officer | Security supervisor |
|---|---|---|
| Report lost or found items with photos (blur, low-light and EXIF checks) | Log items handed in at the desk, print tamper-evident labels | Everything an officer can do |
| Search found items; get alerts for strong matches (75%+), with the reasons shown | Inventory with shelf locations | Decide disputes between competing claimants |
| Claim an item by answering a hidden-detail question | Verify claims: the answer next to both hidden details | Analytics: recovery rate, loss hotspots, ageing; CSV/PDF export |
| Hand over by QR code (rotating every 60 s) at a desk or safe zone | Release desk items by scanning the owner's QR, with an ID check | Staff roles, retention periods, disposal approvals |
| Anonymous chat with masked contact details; report or block | Desk overview | Flagged chats, full audit log |
| Points, badges, leaderboard and reward vouchers | | |

## Architecture

A modular monolith: one Express API made of **10 services**, following the C4 diagrams of the PM1 document.
Each service has 4 components. Each component has a Controller (HTTP), a Manager (business rules)
and a Model (SQL). Services call each other only through the interface their `index.js` exports.

```
React (Vercel) ──HTTPS/JSON──▶ Express API (Vercel function) ──SSL──▶ PostgreSQL (Supabase)
                                 └─ 10 services; background jobs via a daily Vercel Cron
```

| # | Service | Components | Owner |
|---|---|---|---|
| SS1 | Account | login, session, profile, deletion | Ahmed Mohamed |
| SS2 | Report | lost-report, found-report, search, tracking | Ahmed Mohamed |
| SS3 | Image | photo-check, attribute, ocr, privacy-blur | Ahmed Ataf |
| SS4 | Match | candidate, score, ranking, feedback | Ahmed Ataf |
| SS5 | Claim | ownership, handover-plan, token, closure | Youssef Ahmed Saad |
| SS6 | Message | chat, masking, block, notification | Ali Adel Ali |
| SS7 | Desk | intake, label, verification, dispute | Ali Adel Ali |
| SS8 | Reward | points, badge, leaderboard, redemption | Youssef Ahmed Saad |
| SS9 | Analytics | recovery, hotspot, ageing, export | Mahmoud Ahmed |
| SS10 | Governance | roles, audit, retention, disposal | Mahmoud Ahmed |

See [backend/modules/README.md](backend/modules/README.md) for how a service is built.

### Security and privacy

- bcrypt passwords; lockout after 5 failed sign-ins; JWT sessions that end on logout, role change or 30 min of staff inactivity
- Hidden details and claim answers encrypted with AES-256-GCM
- Role checks on every staff route; every important action in an append-only audit log
- Photos: EXIF location removed, ID cards blurred publicly, originals for security staff only
- Helmet headers, CORS allow-list, rate limiting, row-level security on every table (blocks Supabase's public API)

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, React Router, qrcode |
| Backend | Node.js 20+, Express 5, pg, bcryptjs, jsonwebtoken, express-validator, multer, sharp, tesseract.js (OCR), pdfkit |
| Database | PostgreSQL on Supabase (23 tables; uploaded files stored in `stored_files`) |
| Hosting | Vercel (frontend static site + backend serverless function, free plan) |

## Project layout

```
backend/
  app.js, server.js        Express app; local server with background jobs on timers
  api/index.js, vercel.json   Vercel entry point and config (daily cron for the jobs)
  modules/<service>/       the 10 services
  shared/                  database, errors, crypto, storage, middleware
  db/schema.sql            full schema for a new database
  db/migrations/           001-004, for the existing Supabase database
  db/seed.js               demo accounts and data
frontend/
  src/lib/                 API client, auth context, hooks
  src/components/          layout (role menus), UI kit, QR code + scanner
  src/pages/               student/, desk/, supervisor/, shared pages
DEPLOYMENT.md              how to deploy (two Vercel projects + Supabase)
```

## Run it locally

You need Node.js 20+ and a PostgreSQL database (a free Supabase project works).

```
cd backend
npm install
copy .env.example .env      # then fill in the values
npm run db:schema           # new, empty database   (or: npm run db:migrate for the existing one)
npm run seed                # demo accounts, password = SEED_PASSWORD
npm run dev                 # http://localhost:5000/api/health
```

```
cd frontend
npm install
copy .env.example .env      # VITE_API_URL=http://localhost:5000/api
npm run dev                 # http://localhost:5173
```

Demo accounts: `owner.demo@`, `finder.demo@` (students), `guard.demo@` (officer) and
`supervisor.demo@aiu.edu.eg`. Their password is not published here; ask the team.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md). Every push to `main` redeploys the backend and frontend.

## Team

| Member | Branch | Services |
|---|---|---|
| Ahmed Mohamed | `ahmed-mohamed` | Account, Report |
| Ali Adel Ali | `ali-adel` | Message, Desk |
| Ahmed Ataf | `ahmed-ataf` | Image, Match |
| Youssef Ahmed Saad | `youssef-saad` | Claim, Reward |
| Mahmoud Ahmed | `mahmoud-ahmed` | Analytics, Governance |

How we work with branches: [CONTRIBUTING.md](CONTRIBUTING.md).
