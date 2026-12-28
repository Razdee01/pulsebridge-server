# AGENTS.md

## Commands (package.json)
- Install: `npm install`
- Dev (tsx watch): `npm run dev` (entry `src/server.ts`)
- Build: `npm run build` (`tsc`, outDir `dist/`, rootDir `src/`)
- Start built server: `npm run start` (`node dist/server.js`)
- No lint/test/format scripts are configured; verify changes with `npm run build` (and `npm run dev` for runtime checks).

## Runtime / env
- `src/server.ts` loads `.env` via `dotenv` before app boot; `MONGO_URI` is required (process exits if missing). Also used: `PORT` (default 5000), `CLIENT_URL` (CORS origin and Stripe funding success/cancel base URL, default `http://localhost:3000` in CORS), `JWT_SECRET` (present in env), `BETTER_AUTH_URL` (optional; see auth), `STRIPE_SECRET_KEY` (test key `sk_test_...`; funding checkout/confirm return `500` JSON when missing/non-test).
- `.env` is gitignored but may exist locally with real credentials—never commit or paste secrets.

## Architecture (what's wired)
- Express app: `src/app.ts` mounts `/api/health`, `/api/users` (`src/modules/users/user.routes.ts`), `/api/admin` (`src/modules/admin/admin.routes.ts`), `/api/donors`, `/api/dashboard` (`src/modules/dashboard/dashboard.routes.ts`), `/api/funding` (`src/modules/funding/funding.routes.ts`), and `/api/requests` (`src/modules/requests/request.routes.ts`); global 404 + error handlers return JSON `{ success, ... }`.
- Domain layout: `src/modules/<domain>/{model,routes,controller,validation}.ts`; shared middleware in `src/middleware/`.
- Data: MongoDB/Mongoose (`UserProfile`, `DonationRequest`, `Funding` in `fundings`). TypeScript is strict (`tsconfig.json`, Node16 module/resolution, ES2022).

## Auth / RBAC (non-obvious)
- Auth is delegated to Better Auth, not local JWT issuance: `requireAuth` (`src/middleware/auth.ts`) calls `GET {BETTER_AUTH_URL || CLIENT_URL || http://localhost:3000}/api/auth/get-session`, forwarding request `cookie`/`authorization` headers.
- On a valid session, `requireAuth` upserts/loads a `UserProfile` by `authUserId` (auto-creates default `role=donor`, `status=active`) and sets `req.authSession` + `req.userProfile`.
- Use `requireRole(...)`, `adminOnly`, and `blockBlockedUsers` (`src/middleware/rbac.ts`) for protected actions. Blocked users cannot create/commit requests; admin can bypass request status-transition rules and manage/delete broadly (see `request.controller.ts`).
- Admin user management is under `/api/admin/users` (list with `search`/`role`/`status` filters), `PATCH /api/admin/users/:id/role`, and `PATCH /api/admin/users/:id/status`; self-demotion and self-blocking are rejected with `409`.

## Domain quirks
- Request status flow is enforced in `request.controller.ts` (`pending -> inprogress|done|canceled`, `inprogress -> done|canceled`; admin bypasses transition check). Legacy stored statuses (`in_progress`, `fulfilled`, etc.) are normalized before transition/filter checks. `PATCH /api/requests/:id/donate` commits the current user as donor and moves a `pending` request to `inprogress`.
- Request/validation enums (blood group, status, roles) are duplicated across model/validation/middleware—keep them in sync when changing.
- `GET /api/requests` uses `optionalAuth` so the public `/requests` feed works without a session; authenticated calls attach the profile for `mine=true` (which still returns `401` without auth). Returns requests sorted by `createdAt` with `page`/`limit` pagination (default 10, max 50), optional `bloodGroup`/`status`/`district` filters, and `{ requests, data, pagination }` in the response. List/detail responses enrich `requesterName`/`requesterEmail` and `donorName`/`donorEmail` from profiles (falling back to stored values). `GET /api/requests/:id` remains authenticated and returns one by id. Public pending list is `GET /api/requests/public`.
- `GET /api/dashboard/stats` (volunteer/admin only) returns real `totalDonors`, `totalFunding` (sum of `paid` `fundings.amount`), `totalRequests`, and status counts used by the shared admin/volunteer dashboard home.
- `GET /api/funding` (authenticated) returns paginated `{ name, amount, date, currency }` donations newest first + `totalFunding` (paid sum). `POST /api/funding/checkout` creates a Stripe test Checkout Session (returns `{ url }`), and `POST /api/funding/confirm` verifies `payment_status === "paid"` then idempotently upserts by unique `stripeSessionId`. Canonical frontend route is `/dashboard/funding`; Stripe returns to `/dashboard/funding?session_id=...`.
- Volunteers/admins can update status on any request (`PATCH /api/requests/:id/status`); non-privileged owners are limited to their own requests. Delete remains owner-or-admin.
