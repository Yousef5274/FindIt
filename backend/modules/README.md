# Backend services

One folder per service from the Level 1 container diagram. Each service has the 4
components of its Level 2 diagram, and each component follows the Level 3 pattern:

| File | Role (class diagram) | Does |
|---|---|---|
| `<component>.controller.js` | Controller | Reads the HTTP request, calls the manager, sends JSON. No SQL, no rules. |
| `<component>.manager.js` | Manager (implements the interface) | The business rules (FRs). Throws `HttpError`s for bad requests. |
| `<component>.model.js` | Model | SQL for this component only. |

Each service's `index.js` defines its HTTP routes and exports its **provided interface**.
Other services only use that export, never another service's internal files:

```js
const image = require("../../image");          // IImage
await image.photoCheck.savePhotos(reportId, files);

const governance = require("../../governance"); // IGovernance
await governance.audit.logAction({ actorId, action: "report.close", entityType: "report", entityId });
```

## Who owns what

| Service | Folder | Components | Owner |
|---|---|---|---|
| SS1 Account | `account/` | login, session, profile, deletion | Ahmed Mohamed |
| SS2 Report | `report/` | lost-report, found-report, search, tracking | Ahmed Mohamed |
| SS3 Image | `image/` | photo-check, attribute, ocr, privacy-blur | Ahmed Ataf |
| SS4 Match | `match/` | candidate, score, ranking, feedback | Ahmed Ataf |
| SS5 Claim | `claim/` | ownership, handover-plan, token, closure | Youssef Ahmed Saad |
| SS6 Message | `message/` | chat, masking, block, notification | Ali Adel Ali |
| SS7 Desk | `desk/` | intake, label, verification, dispute | Ali Adel Ali |
| SS8 Reward | `reward/` | points, badge, leaderboard, redemption | Youssef Ahmed Saad |
| SS9 Analytics | `analytics/` | recovery, hotspot, ageing, export | Mahmoud Ahmed |
| SS10 Governance | `governance/` | roles, audit, retention, disposal | Mahmoud Ahmed |

All 10 services are built: 77 API routes and 6 background jobs. A service can also declare
background jobs in its `index.js` (`jobs: [{ name, everyMinutes, run }]`); `shared/jobs.js` runs them.

## Building a component

1. Write the SQL in `<component>.model.js`.
2. Replace the `NotImplementedError` in `<component>.manager.js` with the real rules.
3. Add `<component>.controller.js` and its routes in the service's `index.js`.
   Protect routes with `authenticate` (signed in) and `requireRole("guard")` /
   `requireRole("supervisor")` for staff pages.
4. Log important actions with `governance.audit.logAction(...)`.

`modules/report/tracking/` is a complete example of all three files.

## Shared code (`../shared`)

- `database.js` - `query(sql, params)` and `transaction(async client => ...)`
- `errors.js` - `badRequest`, `forbidden`, `notFound`, `conflict`, `NotImplementedError`
- `crypto.js` - `encrypt` / `decrypt` for hidden details (AES-256-GCM)
- `storage.js` - `save` / `read` / `remove` uploaded files (kept in the `stored_files` table)
- `middleware/` - `validate`, `upload` (photos), `error-handler`
