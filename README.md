# PulseBridge — Server

REST API server for PulseBridge, a blood donation coordination platform connecting donors, volunteers, and admins.

## Live URL

- Backend API: _Not deployed yet (add the Render/Railway/Vercel URL here after deployment)_
- Local API: `http://localhost:5000`

## Purpose

The server exposes JWT-protected APIs for user profiles, donation requests, donor search, dashboard statistics, admin user management, Stripe funding, and an AI blood donation chatbot. It stores profiles, requests, and funding records in MongoDB via Mongoose.

## Key Features

- **JWT auth exchange**: `POST /api/auth/jwt` verifies the Better Auth session via `GET /api/auth/get-session`, upserts/loads the `UserProfile`, and signs a JWT (`JWT_SECRET`). Missing/invalid/expired tokens return `401`; missing `JWT_SECRET` returns `500` JSON for private APIs.
- **Roles & status**: `donor`, `volunteer`, `admin`; `active` or `blocked`. Blocked users cannot create/edit/commit to donation requests (`403`).
- **Donation requests**: public pending list (`GET /api/requests/public`), paginated/filterable list (`GET /api/requests`), detail (`GET /api/requests/:id`), create (`POST /api/requests`), edit (`PATCH /api/requests/:id`), donor commit (`PATCH /api/requests/:id/donate`), status updates (`PATCH /api/requests/:id/status`), and owner/admin delete (`DELETE /api/requests/:id`). Transitions: `pending -> inprogress|done|canceled`, `inprogress -> done|canceled`; admin bypasses transition checks.
- **Donor directory**: `GET /api/donors` returns active donors filtered case-insensitively by blood group, district, and upazila.
- **Dashboard stats**: `GET /api/dashboard/stats` (volunteer/admin) returns total donors, total paid funding, total requests, and status counts.
- **Admin management**: `GET /api/admin/users` with search/role/status filters, `PATCH /api/admin/users/:id/role`, and `PATCH /api/admin/users/:id/status` (self-demotion and self-blocking rejected with `409`).
- **User profiles**: `GET /api/users/me`, `PATCH /api/users/me`, and `POST /api/users/sync` to keep profile fields and avatar in sync with Better Auth.
- **Funding**: `GET /api/funding` (paid totals + paginated donor/amount/date list), `POST /api/funding/checkout` (Stripe test Checkout Session), and `POST /api/funding/confirm` (verifies paid status and idempotently upserts by `stripeSessionId`).
- **AI chatbot**: `POST /api/chatbot` with optional auth, Zod validation, in-memory rate limiting (30 requests/minute), provider timeout, deterministic grounded fallback, and no PII. Covers eligibility, preparation, donation process, aftercare, and includes a medical disclaimer.
- **Health check**: `GET /api/health`.

## Tech Stack & npm Packages

- `express`, `cors`, `cookie-parser`, `dotenv`
- `mongoose` for MongoDB models and queries
- `jsonwebtoken` for JWT mint/verification
- `zod` for request validation
- `stripe` for funding checkout/confirmation
- `tsx` and `typescript` for development/build

## Getting Started

```bash
npm install
npm run dev
```

Build and run:

```bash
npm run build
npm run start
```

### Environment Variables

Create a `.env` file:

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
DB_NAME=pulsebridge
CLIENT_URL=http://localhost:3000
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=2h
STRIPE_SECRET_KEY=sk_test_...
# Optional chatbot provider configuration
GEMINI_API_KEY=your_gemini_key
# or OPENAI_API_KEY=your_openai_key
CHATBOT_MODEL=
CHATBOT_TIMEOUT_MS=8000
```

## API Overview

| Method | Route | Access |
| --- | --- | --- |
| GET | `/api/health` | Public |
| POST | `/api/auth/jwt` | Better Auth session cookie |
| GET | `/api/requests/public` | Public (pending only) |
| GET | `/api/requests` | Public / optional auth (`mine=true` requires auth) |
| GET | `/api/requests/:id` | Authenticated |
| POST | `/api/requests` | Authenticated, not blocked |
| PATCH | `/api/requests/:id` | Owner or admin, not blocked |
| PATCH | `/api/requests/:id/donate` | Authenticated, not blocked |
| PATCH | `/api/requests/:id/status` | Owner/volunteer/admin (transition rules) |
| DELETE | `/api/requests/:id` | Owner or admin |
| GET | `/api/donors` | Public |
| GET | `/api/users/me` | Authenticated |
| PATCH | `/api/users/me` | Authenticated |
| POST | `/api/users/sync` | Authenticated |
| GET | `/api/dashboard/stats` | Volunteer/admin |
| GET | `/api/admin/users` | Admin |
| PATCH | `/api/admin/users/:id/role` | Admin |
| PATCH | `/api/admin/users/:id/status` | Admin |
| GET | `/api/funding` | Authenticated |
| POST | `/api/funding/checkout` | Authenticated |
| POST | `/api/funding/confirm` | Authenticated |
| POST | `/api/chatbot` | Public / optional auth |

## Notes

- All responses use JSON with `{ success, ... }`; global 404 and error handlers return JSON.
- `CLIENT_URL` configures CORS and the Stripe checkout success/cancel return base URL.
- Stripe endpoints require a test key prefixed with `sk_test_`; otherwise they return `500` JSON.
