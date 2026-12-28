# AGENTS.md

## Commands (package.json)
- Install: `npm install`
- Dev (tsx watch): `npm run dev` (entry `src/server.ts`)
- Build: `npm run build` (`tsc`, outDir `dist/`, rootDir `src/`)
- Start built server: `npm run start` (`node dist/server.js`)
- No lint/test/format scripts are configured; verify changes with `npm run build` (and `npm run dev` for runtime checks).

## Runtime / env
- `src/server.ts` loads `.env` via `dotenv` before app boot; `MONGO_URI` is required (process exits if missing). Also used: `PORT` (default 5000), `CLIENT_URL` (CORS origin and Stripe funding success/cancel base URL, default `http://localhost:3000` in CORS), `JWT_SECRET` (required for private APIs; server still boots without it, but JWT mint/verify return `500` JSON with a clear message), `JWT_EXPIRES_IN` (optional token lifetime, default `2h`), `BETTER_AUTH_URL` (optional; see auth), `STRIPE_SECRET_KEY` (test key `sk_test_...`; funding checkout/confirm return `500` JSON when missing/non-test).
- `.env` is gitignored but may exist locally with real credentials—never commit or paste secrets.

## Architecture (what's wired)
- Express app: `src/app.ts` mounts `/api/auth` (`src/modules/auth/auth.routes.ts` — `POST /api/auth/jwt`), `/api/health`, `/api/users` (`src/modules/users/user.routes.ts`), `/api/admin` (`src/modules/admin/admin.routes.ts`), `/api/donors`, `/api/dashboard` (`src/modules/dashboard/dashboard.routes.ts`), `/api/funding` (`src/modules/funding/funding.routes.ts`), and `/api/requests` (`src/modules/requests/request.routes.ts`); global 404 + error handlers return JSON `{ success, ... }`.
- Domain layout: `src/modules/<domain>/{model,routes,controller,validation}.ts`; shared middleware in `src/middleware/`.
- Data: MongoDB/Mongoose (`UserProfile`, `DonationRequest`, `Funding` in `fundings`). TypeScript is strict (`tsconfig.json`, Node16 module/resolution, ES2022).

## Auth / RBAC (non-obvious)
- Browser login/register stays on Better Auth. The frontend token helper (`src/lib/jwt.ts`) calls `POST /api/auth/jwt` with credentials; that endpoint verifies the Better Auth session via `GET {BETTER_AUTH_URL || CLIENT_URL || http://localhost:3000}/api/auth/get-session`, upserts/loads the `UserProfile` by `authUserId` (default `role=donor`, `status=active`), and signs a JWT (`sub`/`userId`, `email`, `role`, `status`) with `JWT_SECRET` (`src/modules/auth/jwt.ts`).
- Private Express APIs use `requireAuth` (`verifyJwt`) in `src/middleware/auth.ts`: it requires `Authorization: Bearer <jwt>`, verifies signature/expiry, then re-reads `UserProfile` by `authUserId` for fresh `role`/`status` and sets `req.user`, `req.userProfile`, and `req.authSession`. Missing/invalid/expired tokens return `401`; missing `JWT_SECRET` returns `500` JSON. Public endpoints (`GET /api/requests`, `/api/requests/public`, `/api/donors`, `/api/auth/jwt`, `/api/health`) do not require a Bearer token; `GET /api/requests` uses `optionalAuth` and `mine=true` still returns `401` without a valid token.
- Frontend `fetchWithJwt` caches the minted JWT in memory, attaches `Authorization: Bearer`, and on `401` refreshes it once and retries; logout clears it. Next.js `src/proxy.ts` remains cookie-presence based only (no JWT/role check) to avoid reload redirect loops.
- Use `requireRole(...)`, `adminOnly`, and `blockBlockedUsers` (`src/middleware/rbac.ts`) for protected actions. Blocked users cannot create/commit requests (`403`); volunteers can view all requests and update status but cannot manage users or delete others' requests; admins can manage users/roles/status and all requests (see `request.controller.ts`, `admin.routes.ts`).
- Admin user management is under `/api/admin/users` (list with `search`/`role`/`status` filters), `PATCH /api/admin/users/:id/role`, and `PATCH /api/admin/users/:id/status`; self-demotion and self-blocking are rejected with `409`.

## Domain quirks
- Request status flow is enforced in `request.controller.ts` (`pending -> inprogress|done|canceled`, `inprogress -> done|canceled`; admin bypasses transition check). Legacy stored statuses (`in_progress`, `fulfilled`, etc.) are normalized before transition/filter checks. `PATCH /api/requests/:id/donate` commits the current user as donor and moves a `pending` request to `inprogress`.
- Request/validation enums (blood group, status, roles) are duplicated across model/validation/middleware—keep them in sync when changing.
- `GET /api/requests` uses `optionalAuth` so the public `/requests` feed works without a session; authenticated calls attach the profile for `mine=true` (which still returns `401` without auth). Returns requests sorted by `createdAt` with `page`/`limit` pagination (default 10, max 50), optional `bloodGroup`/`status`/`district` filters, and `{ requests, data, pagination }` in the response. List/detail responses enrich `requesterName`/`requesterEmail` and `donorName`/`donorEmail` from profiles (falling back to stored values). `GET /api/requests/:id` remains authenticated and returns one by id. Public pending list is `GET /api/requests/public`.
- `GET /api/dashboard/stats` (volunteer/admin only) returns real `totalDonors`, `totalFunding` (sum of `paid` `fundings.amount`), `totalRequests`, and status counts used by the shared admin/volunteer dashboard home.
- `GET /api/funding` (authenticated) returns paginated `{ name, amount, date, currency }` donations newest first + `totalFunding` (paid sum). `POST /api/funding/checkout` creates a Stripe test Checkout Session (returns `{ url }`), and `POST /api/funding/confirm` verifies `payment_status === "paid"` then idempotently upserts by unique `stripeSessionId`. Canonical frontend route is `/dashboard/funding`; Stripe returns to `/dashboard/funding?session_id=...`.
- Volunteers/admins can update status on any request (`PATCH /api/requests/:id/status`); non-privileged owners are limited to their own requests. Delete remains owner-or-admin.
