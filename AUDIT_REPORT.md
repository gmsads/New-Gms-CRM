# GMS CRM: Full-Stack Audit (Dec 2026)

**Scope:** backend (Express 5 / Mongoose 9 / Socket.IO), frontend (React 19 / Vite 8 / Tailwind), the main workflows, and responsiveness.
**Method:** I read the code, ran the API against an in-memory MongoDB with seeded test users, probed it for security issues, and ran a Playwright suite on 5 device profiles (iPhone 13 on WebKit, Pixel 5, iPad Mini, 1280 laptop, 1920 desktop) with Admin and Sales Exec roles. Each run covered 24 admin routes and 14 exec routes, checking layout overflow, console and page errors, failing API calls, the mobile drawer, login, and RBAC.

**Result after fixes:** 30/30 Playwright tests pass. No API 4xx/5xx, console errors or page crashes on any swept route.

---

## 1. Fixed in this pass (verified)

### Security (Critical/High)
| # | Issue | Evidence | Fix |
|---|---|---|---|
| S1 | **JWT secret mismatch with public fallbacks.** The signer fell back to `gms_secret_2026` and the verifier to `fallback_secret`. If `JWT_SECRET` was missing, every login broke, and anyone could forge tokens from the public strings. | `auth.controller.js`, `auth.guard.js`, `socketManager.js` | One source, `config/jwt.js`. Production refuses to start without a secret. |
| S2 | **Tokens stayed valid after a password change or reset** for the full 7 days. | Probe: old token → `200` after change | `protect()` rejects tokens issued before `passwordChangedAt`. change-password returns a fresh token, and the frontend stores it. |
| S3 | **No brute-force protection on login.** `authLimiter` was never applied, and its limit was 1000/15 min. | Probe: 30 wrong passwords → 30×401 | 20 failed attempts per 15 min, successful logins not counted. Added `express-rate-limit` to package.json and `trust proxy` so users behind nginx aren't counted as one IP. Probe now: 20×401 then 429. |
| S4 | **Public `/api/auth/setup` disclosed the admin's login ID, email and default password.** | Probe | Returns `409 Setup already completed`. A first-run admin must now change the default password. |
| S5 | **Socket.IO room hijack.** Any user could `join_room("user_<id>")` or `role_ADMIN` and receive other people's events. | `socketManager.js` | Clients can't join `user_*` or `role_*` rooms. |
| S6 | **Role broadcasts never delivered.** The JWT holds only `{id}`, so `socket.user.role` was undefined and admin escalation alerts went nowhere. Socket CORS was also hard-coded to localhost, so sockets failed in production. | code | Role and status are loaded from the DB on connect. CORS uses the same allow-list as the API. |
| S7 | **WhatsApp webhook accepted unsigned payloads.** Anyone could mark messages delivered, read or failed. | Probe: unsigned POST → 200 | `X-Hub-Signature-256` is verified with `META_APP_SECRET`. ⚠ **Production now rejects webhooks if `META_APP_SECRET` is not set.** |
| S8 | **Visit IDOR.** Any user could edit any visit, including reassigning it. | Probe: exec PATCH on admin's visit → 200 | Only the assignee, the creator or a manager can edit. `createdBy` is set by the server. Probe → 403. |
| S9 | **HR → CEO privilege escalation.** `CEO`/`MD` become ADMIN at runtime but weren't on the restricted-roles list. | `auth.guard.js`, `employee.controller.js` | Added to all three restricted lists. |
| S10 | **Unescaped regex in search** (≈20 call sites). `(` or `[` caused a 500, and crafted patterns allow ReDoS. Exact-match company filters also mis-matched names like `Pvt. Ltd.` | Probe: `?search=(` → 500 | `utils/escapeRegex.js` applied everywhere. Probe → 200. |
| S11 | Frontend had **no route-level access control**. A sales exec could open `/settings` (banking/tax), `/admin-hr`, `/product-management` and more by typing the URL. | Playwright RBAC probe | `RequireAccess` guard mirrors the Sidebar's role and permission-key rules. The API still enforces its own checks. |
| S12 | `/api/auth/debug-me` debug route left in production. It didn't leak the password hash, which is `select:false`. | Probe | Removed. |
| S13 | **Mass assignment on 20+ create/update endpoints.** Raw `req.body` went straight into `create()`/`findByIdAndUpdate()`. Callers could send Mongo operators (`$unset`, `$set`, `$inc`) and overwrite server-owned fields (`_id`, `createdBy`, timestamps, `isDeleted`, `branch`). **Any logged-in user could edit any task, and any sales exec could edit any client.** | Code review; probes | New `utils/safeBody.js` strips operators and system fields. It's applied to campaign, client, task, vendor (4), HR compensation/payslip, documents, exit, recruitment (3), training, KPI and incentive rules, labour, vehicle, and visit. **Tasks:** only the creator, the assignee or a manager role can edit; an assignee who didn't create it can only change status and description. **Clients:** execs can edit only clients assigned to them (or unassigned) and can't change `assignedTo` or `totalSpend`. All verified by probes. |

### Broken features / crashes
| # | Issue | Fix |
|---|---|---|
| B1 | **HR Dashboard always showed fabricated numbers** (156 employees, $1.2M payroll, invented alerts). Its fetch had no auth header, so it always got a 401 and fell back to hard-coded demo data. The API also returned a different shape than the UI reads. | Fetch is authenticated. The endpoint returns the UI's shape with real counts (workforce, attrition, open roles, new joiners, data-driven alerts). Payroll shows "—" because salary data is admin-only. Errors show an error state, not fake data. |
| B2 | **Vendor Assignments and Vendor Payments screens were broken.** `/vendors/:id` was declared before `/assignments` and `/payments` (`Invalid _id: assignments`). | Route order fixed. Both return 200. |
| B3 | **HR Control Panel → Audit Trail tab crashed** (`settingsModal is not defined`), and "Manage Roles/Departments" did nothing. | Modal moved into the component that owns the state. Regression test added. |
| B4 | **Hooks after an early return.** AfterCallModal, ImportPreviewModal, RoutePlaybackModal and MyLeads: opening the modal crashed with "Rendered more hooks than during the previous render". | Wrapper/content split keeps hook order stable. |
| B5 | Client 360 **Documents and Timeline tabs were always empty** (undefined `clientId`). | Pass `phone` and `company`, matching the service signature. |
| B6 | Sales Exec dashboard **target was always blank** (`targetApi` never imported). | Import added. |
| B7 | Prospect details **"Back to Dashboard" threw an error** (`navigate` undefined). | `useNavigate()` added. |

### Found with seeded data (second pass)
172 records were created through the API (team, 30 prospects, 12 orders with payments, quotations, appointments, follow-ups, tele-sales leads, tasks, targets, vendors, leaves, HR candidates), with 12 users across 10 roles. Then every screen was swept on 5 devices, and 30+ endpoints were called repeatedly and in bursts of 40 concurrent requests.

| # | Issue | Fix |
|---|---|---|
| D1 | **Order Fulfillment chart on the main dashboard undercounted.** Its buckets omitted `Pending_Approval` and `Design_Review`, so 11 of 12 new orders were missing. | Buckets cover every non-cancelled status. |
| D2 | **Settings → Integrations always 500.** The controller seeds `WHATSAPP`, `GOOGLE_ADS` and `GOOGLE_BUSINESS`, which the model's enum rejected. The UI silently showed fallback data. | Enum extended. Returns 200. |
| D3 | **`/analytics/stats` top/least products changed on every call**: 5 different responses in 10 identical calls. Sorting on quantity alone left ties unordered. "Least" was ranks 6–10 of a top-10 cut, so a product could be in both lists. | Deterministic sort (quantity, revenue, name). "Least" is the lowest sellers, with no overlap. Clients and executives get tie-breakers too. Stable across 15 calls. |
| D4 | **Order numbers had gaps.** The counter incremented before validation, so each rejected order burned a number. | Order is validated before a number is taken. Numbers are contiguous. |
| D5 | **Appointment input errors returned 500** (past date, missing remark, bad transition). Every failure also did a synchronous `appendFileSync('error.log')`, and `linkOrder` was exported twice. | One error mapper: 400, 403 or 404 as appropriate, with only real 5xx errors logged through the logger. Duplicate export removed. |
| D6 | **Sidebar "Performance" opened a blank page** (empty placeholder component). | Shows "Coming soon", like the other unfinished pages. |
| D7 | **Designer, production and service roles waited for 5 dashboard requests before being redirected**, and one was a 403 on `/orders`. | They are redirected before any fetch. |
| D8 | **Dashboard and sidebar downloaded full lists just to count them.** The dashboard pulled up to 5,000 orders (silently truncating past that) plus every prospect and appointment. For execs, the sidebar re-downloaded all prospects and appointments every 30 s for badge numbers. | New `GET /api/analytics/dashboard-summary` returns grouped rows (by order status/type, prospect priority/stage, appointment status, top-5 products, daily revenue buckets, and available years), filtered server-side by period in the user's timezone. New `GET /api/analytics/sidebar-badges` returns the three exec badge counts. Both apply the same role scoping as the list endpoints. Payload went from 22.8 KB to 1.5 KB with seed data, and it no longer grows with record count. Every number matches the old client-side result for 8 roles (`compare-summary.js`), and the month filter refetches once. |
| D9 | **The dashboard's Appointments chart always showed 0 Completed and 0 Canceled.** It checked for `COMPLETED`/`CANCELED`, which the model never uses. | Mapped to real statuses. Completed = `SALE_CONFIRMED`, `LOST`, `FOLLOWUP_REQUIRED`. Upcoming = `PENDING`, `SCHEDULED`, `RESCHEDULED`, `IN_PROGRESS`. Canceled = `CANCELLED`, `CLIENT_NOT_AVAILABLE`. |

**Verified:**
- Order math (subtotal, 18% tax, grand total, paid, balance) and revenue totals match across `/orders`, `/orders/stats` and `/payments`.
- No status or body fluctuation on any other endpoint. Burst p95 is at most 0.3 s with zero errors.
- Final sweep: 80/80 tests, with no API errors, console errors, overflow, or NaN/undefined/Invalid Date text.

### Responsiveness (phones)
Tables in **Payments, Analytics, HR Control Panel (Employees + Audit)** sat in `overflow-hidden` wrappers, so columns were cut off with no way to scroll. Also fixed: the **Target Assignment** tab bar (`w-max`), the **Tele-Sales dashboard** title (`truncate` couldn't shrink), and the **HR Control Panel** header buttons. All of these now scroll or wrap. Re-sweep: no clipped content on 390px or 393px widths. The mobile drawer opens correctly on phone and tablet.

### Performance
| Before | After |
|---|---|
| The login page preloaded **pdf (631 kB) + charts (407 kB) + vendor + ui ≈ 1.4 MB (~410 kB gzip)**. Cause: `manualChunks` forced jspdf/recharts into named chunks, and the dashboard (which uses recharts) was imported eagerly. | Login preloads only `vendor` + `ui` + `api`. jspdf, recharts and xlsx load only with the pages that use them. `UnifiedDashboard` and `PerformanceDashboard` are lazy-loaded. |
| The service worker was registered in **dev**. It cached Vite modules and turned aborted requests into fake `503 Offline` responses (seen during testing). | SW registers only in production builds. |

---

## 2. Not fixed: recommended next steps (by priority)

### High
1. **Schema validation per endpoint.** S13 blocks operators, system fields and cross-user edits, but any role allowed on a route can still change any ordinary field (for example, HR can edit payslip amounts, even though the RBAC matrix marks salary as admin-only). Decide those business rules and add per-endpoint schemas (e.g. `zod`).
2. **Docker exposes Redis (6379, no password) and Mongo (27017) on the host.** On EC2 with an open security group that's remote takeover. Remove the `ports:` mappings for both, or bind to `127.0.0.1`, and set `requirepass`.
3. **`express-mongo-sanitize` is disabled.** Re-enable it in an Express-5-compatible way (sanitize `req.body`/`req.params` only), or validate input types at each endpoint.
4. **JWT kept in localStorage with a 7-day lifetime and no refresh.** Any XSS means full account takeover. Move to an httpOnly, SameSite cookie with short-lived access tokens and a refresh token.
5. **Route modules are mounted inside `try/catch` that only logs.** A broken module silently disappears in production, and its endpoints 404. Fail fast at boot instead.

### Medium
6. **50 MB JSON body limit** on every route. Use about 1 MB by default and raise it only on upload routes.
7. `GET /api/employees` defaults to `limit=1000` with no real pagination, and any role can list every employee's name, email and role.
8. **Second tab kicks out the first.** The socket layer force-disconnects the older socket per user. Track a set of sockets per user instead.
9. The workforce offline ping queue (`localStorage`) isn't scoped per user, so pings queued by user A can be sent with user B's token after switching accounts.
10. Employee ID generation (`emp-XXXX`) is race-prone, sorts by string, and breaks after `emp-9999`. Use an atomic counter (there's already a `counter.model.js`).
11. Duplicate Mongoose index declarations: warnings for QualityReview, CompanionDevice and StopHistory.
12. **My Leads (mobile):** 15 tap targets smaller than 32px. Aim for 44px.
13. The global `mousedown` listener in `App.jsx` closes modals by guessing at the DOM. It's fragile; give modals proper `onBackdropClick` handlers.
14. **Execs can't see their own new orders in My Orders.** `Pending_Approval` orders are filtered out for exec roles and appear only under Approvals. Confirm this is intended; if it is, add a hint on the page.
15. **A manager with no team sees empty lists with no explanation** (prospects, orders and leads are scoped to team members). Show a "you have no team yet" message.
16. `/orders/stats.totalOrderValue` only counts orders that have a payment, despite its name. It is unused in the UI today.
17. The leads list footer reads "Showing 0 to 7 of 7"; it should say "1 to 7".
### Architecture & code health
- **Duplicated codebases:** `pages/SalesExec/*` and `modules/sales/*` both contain `Panels.jsx` (205 kB and 176 kB), `ProspectTable.jsx`, and so on. `pages/SalesExec/components/Panels.jsx` and `modules/hr/HRRecruitment.jsx` **don't even parse**: they're dead code. Delete the stale copies.
- **God components:** `Panels.jsx` (205 kB) and `ExecDashboard.jsx` (93 kB, 173 kB built). Split them by feature, which also improves code-splitting.
- **Empty placeholder files** (0 bytes): `app/router.jsx`, `app/store.js`, `routes/*.routes.jsx`, `layouts/*.jsx`, `pipeline.*`, `role.model.js`, `config/env.js`, `config/logger.js`, `config/constants.js`, plus about 25 scratch/test scripts in `backend/` root and 2 MB of committed lint and bundle reports. Clean these up and add them to `.gitignore`.
- **No working test suite:** the `jest` script exists but jest isn't installed. Lint: 592 unused vars, 84 missing hook deps, 68 setState-in-effect.
- Three different HTTP clients (`api.js`, `authFetch`, raw `fetch` with hand-built headers). The HR Dashboard bug (B1) came from exactly this. Standardize on one client that always attaches auth.
- `start-backend.bat` and `start-frontend.bat` hard-code `c:\Users\prade\...`.
- Overall the backend layering (routes → controllers → domain models/services, workflows, a queue and cache factory with in-memory fallbacks) is reasonable. The biggest gaps are input validation, authorization consistency and frontend duplication, not the core structure.

---

## 3. Files changed
**Backend:** `src/config/jwt.js` (new), `src/utils/escapeRegex.js` (new), `src/app.js`, `src/guards/auth.guard.js`, `src/socket/socketManager.js`, `src/api/controllers/{auth,hrDashboard,visit,notificationWebhook,employee,prospect,order,invoice,quotation,target,activity,analytics}.controller.js`, `src/api/routes/{auth,vendor}.routes.js`, `src/api/middlewares/rateLimiter.js`, `src/domains/users/user.model.js`, `src/domains/telecrm/services/lead.service.js`, `src/services/product.service.js`, `src/services/workflows/appointmentWorkflow.service.js`, `package.json`/`package-lock.json` (express-rate-limit). Second pass: `src/utils/safeBody.js` (new), `src/api/controllers/appointment.controller.js`, `src/api/controllers/order.controller.js`, `src/api/controllers/analytics.controller.js`, `src/domains/integration/models/integrationRegistry.model.js`, plus the mass-assignment controllers listed under S13.

**Frontend (second pass):** `src/pages/UnifiedDashboard.jsx`, `src/modules/performance/pages/PerformanceDashboard.jsx`, `src/components/layout/Sidebar.jsx`, `src/modules/admin/components/TrendCharts.jsx`, `src/services/api.js`.

**Backend (dashboard aggregation):** `src/services/dashboardSummary.service.js` (new), `src/api/controllers/analytics.controller.js`, `src/api/routes/analytics.routes.js`.

**Frontend:** `src/App.jsx`, `src/main.jsx`, `vite.config.js`, `src/context/AuthContext.jsx`, `src/modules/hr/pages/HRDashboard.jsx`, `src/modules/admin/pages/{AdminHRControl,BusinessIntelligence,TargetAssignment}.jsx`, `src/modules/admin/components/workforce/RoutePlaybackModal.jsx`, `src/modules/leads/pages/{MyLeads,LeadDashboard}.jsx`, `src/modules/leads/components/{AfterCallModal,ImportPreviewModal}.jsx`, `src/modules/sales/pages/ExecDashboard.jsx`, `src/modules/sales/components/Panels.jsx`, `src/modules/sales/components/Client360Tabs/{DocumentsTab,TimelineTab}.jsx`.

## 4. Deployment notes
- Make sure `JWT_SECRET` is set in production; the server now refuses to sign or verify tokens without it.
- Set `META_APP_SECRET`, or WhatsApp delivery webhooks will be rejected in production.
- After deploying, users who change their password are re-issued a token automatically. Tokens from before a password reset stop working, which is intended.

## UI redesign (design system pass)

Applied app-wide through one design layer rather than per-file restyling, because ~170 screens hard-code Tailwind colors.

- **Tokens** (`frontend/tailwind.config.js`): every Tailwind color scale is remapped onto five families: ink (the logo's indigo, used for all actions), paper (cool neutrals), go (success/received), gold (pending/warning) and stop (errors). Coloured button glows are removed, shadows and radii are calmer, and the heaviest font weights are capped.
- **Type** (`index.html`, `src/index.css`): Bricolage Grotesque for page titles, Inter for data, with aligned figures in tables. All-caps tracked micro labels now render in normal case, and nothing renders below 11px.
- **Phones**: 171 action buttons are tagged `btn-icon-sm` and show only their icon under 640px. The label stays as the accessible name. Header actions sit on the title row. Primary location prompts keep their labels.
- **Layout**: page roots no longer add padding inside the layout's padding (55 pages had doubled margins). Settings stacks on phones.
- **Charts**: a shared kit (`src/components/ui/viz.jsx`, `vizTokens.js`) with a colorblind-validated palette. Every chart has one y-axis; the revenue/orders charts used two. Values are written as text next to the marks. 186 hard-coded chart hex colors were remapped.
- **Home dashboard**: greeting and one filter row, then an order-book band showing order value, received vs still to collect, and active orders by fulfilment stage. Below it: a figure strip, revenue by month, orders by client type, prospect priority, appointments, top products and the last three months.
- **Business intelligence**: removed hard-coded "+18% vs period" deltas that were not computed from data. Replaced the 12-color client donut with ranked bars.

- **Tables on phones**: every data table becomes a list of cards under 640px. `src/components/layout/useTableCards.js` runs once in the layout and labels each cell with its column header. CSS in `index.css` lays each row out as a card: the first meaningful cell is the title, the others read "label, value", and actions sit along the bottom. Desktop tables are unchanged. Tables that already have their own phone layout, two-column tables, dialogs and printable previews are left alone; any table can opt out with `data-keep-table`.

- **Manager Team performance and Team targets**: these pages were routed but never built (`TeamDataView` had no content for them), so they showed only a header. New endpoint `GET /api/analytics/team-performance?from&to` returns per-person orders, revenue, amount still to collect, prospects, wins and appointments, plus each target overlapping the period. It uses the same team visibility as the dashboard. Revenue targets show live order value, as `/api/targets` does. Pages: `src/modules/sales/pages/TeamInsights.jsx`.

Still open, found while building these:
- ~~Target visibility~~ **Fixed.** `target.controller.js` used two different definitions of "team". `GET /api/targets` used `reportingManager` while orders and the dashboard use the `Team` model, and roles it didn't name got no filter. Analytics also let an `employee` parameter replace the team filter. Every target route now uses one `targetScope()`: executives see their own targets, others see their team (`Team` plus direct reports), and full-access roles see all. An `employee` filter can only narrow that set. Assigning, editing and progress updates are limited to the same team, and an edit can no longer overwrite `assignedBy` or `history`. Verified per role:
  - designer, production, operations and service managers: 3 targets before, 0 after
  - sales manager: 0 before, 3 after (their whole team)
  - exec requesting a colleague's analytics: 0
  - manager assigning to someone off the team: 403
  - exec updating a colleague's progress: 403
- `performance.service.js` returns placeholder values: a fixed manager SLA score of 90, and an "8% follow-up drop" insight that is always shown.
