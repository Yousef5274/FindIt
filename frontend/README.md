# FindIt frontend

React 19 + Vite. It talks to the backend through `src/lib/api.js`. Set the backend address in `.env`:

```
VITE_API_URL=http://localhost:5000/api      # deployed: https://<service>.onrender.com/api
```

```
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/
npm run lint      # oxlint
```

| Folder | What |
|---|---|
| `src/lib/` | `api.js` (fetch + token), `auth.jsx` (signed-in user), `useApi.js` (loading/error hooks) |
| `src/components/` | `Layout.jsx` (menu per role), `ui.jsx` (shared UI), `Qr.jsx` (QR code + camera scanner) |
| `src/pages/student/` | home, find, report lost/found, my reports + matches, claims, QR handovers, messages, rewards |
| `src/pages/desk/` | security desk: intake + labels, inventory, claim verification, release |
| `src/pages/supervisor/` | analytics, staff and roles, retention, flagged chats, audit log |
| `src/pages/` | login, notifications, settings, help, disputes |

`vercel.json` sends every path to `index.html`, so links like `/desk/claims` work after a reload.
