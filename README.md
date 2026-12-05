# LendLoop

Borrow what you need. Lend what you don't.

Neighborhood tool-lending board built with Next.js (App Router), TypeScript, Clerk, Convex, and n8n.

## Architecture

- **Frontend:** Next.js App Router + Tailwind CSS + Clerk (`@clerk/nextjs`)
- **Backend & AuthZ:** Convex schema, queries, mutations, and HTTP endpoints with role-based access control enforced inside Convex functions (`user` vs `admin`)
- **Automation:** Self-hosted n8n (Docker Compose) handling borrow-request notifications and daily overdue loan reminders

## Local Setup

### 1. Environment Variables

Copy `.env.example` to `.env.local` and fill in your Clerk and Convex values:

```bash
cp .env.example .env.local
```

Set the following in Convex (`npx convex env set KEY value`):

- `CLERK_JWT_ISSUER_DOMAIN` — your Clerk issuer URL (with a JWT template named `convex`)
- `ADMIN_EMAILS` — comma-separated list of admin email addresses
- `N8N_WEBHOOK_SECRET` — shared 32-byte hex secret (`openssl rand -hex 32`)
- `N8N_REQUEST_WEBHOOK_URL` — `http://localhost:5678/webhook/lendloop-request-events` (or your tunnel URL if Convex Cloud calls local n8n)

Set `N8N_WEBHOOK_SECRET` and `CONVEX_SITE_URL` in a `.env` file next to `docker-compose.yml` for n8n.

### 2. Run Next.js and Convex

```bash
npm install
npx convex dev
# in a second terminal:
npm run dev
```

### 3. Run n8n

```bash
docker compose up -d
```

Open `http://localhost:5678`, import the three workflow files from `n8n/workflows/`:

1. `01-request-notification.json`
2. `02-overdue-reminders.json`
3. `03-error-workflow.json`

Activate all three workflows. No secrets are stored in the exported JSON files; they read `$env.N8N_WEBHOOK_SECRET` and `$env.CONVEX_SITE_URL` at runtime.

## Security & Data Minimization

- **Public endpoint minimization:** `tools.listPublic` returns only `_id`, `name`, and `category`—no owner names, emails, or user IDs.
- **Server-side RBAC:** Every authenticated query/mutation calls `requireUser` or `requireAdmin`. Listing edits/deletes and loan approvals/returns verify ownership in Convex functions, not just in the UI.
- **Bidirectional HMAC-SHA256:** Requests between Convex and n8n are signed with `HMAC-SHA256("${timestamp}.${rawBody}", N8N_WEBHOOK_SECRET)` via `X-LendLoop-Signature` and `X-LendLoop-Timestamp`, verified with constant-time comparison and a 5-minute replay window.
- **Idempotent write-backs:** `POST /api/overdue-reminders/ack` checks `idempotencyKey` (`overdue:${loanId}:${dateISO}`) against `automationEvents` before updating `loans.lastReminderSentAt`, so retries do not create duplicate reminders.
- **Error visibility:** n8n HTTP/Code nodes retry up to 3 times and route failures to `LendLoop - 03 Error Handler`; outbound Convex webhook failures are recorded as `workflow_error` events on the loan.

## Production Changes

- Replace the `console.log` notification step in n8n with a transactional email/Slack provider using encrypted n8n credentials.
- Store `N8N_WEBHOOK_SECRET` in a secrets manager with scheduled rotation.
- Add a Svix-verified Clerk webhook for immediate user/role sync instead of relying on session-start upsert.
- Add date-range overlap checks across pending/approved loans and cursor pagination on `listAll` / `listAllAdmin`.
- Ship Convex and n8n logs/errors to Sentry or Datadog and alert on `workflow_error` records.
