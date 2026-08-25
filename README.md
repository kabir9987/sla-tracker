# Support Ticket & SLA Tracker

A support ticket tracker where SLA deadlines are computed using **business hours
only** — nights, weekends, and configured holidays never count against an SLA.

Backend: GraphQL Yoga (schema-first) + Prisma + PostgreSQL, TypeScript strict mode.
Frontend: React + TypeScript (Vite).

---

## Table of contents

- [Project overview](#project-overview)
- [Tech stack](#tech-stack)
- [Architecture overview](#architecture-overview)
- [Database schema overview](#database-schema-overview)
- [SLA calculation approach](#sla-calculation-approach)
- [Status transition rules](#status-transition-rules)
- [Authentication approach](#authentication-approach)
- [Environment variables](#environment-variables)
- [Setup instructions](#setup-instructions)
- [Seed data](#seed-data)
- [Running the backend](#running-the-backend)
- [Running the frontend](#running-the-frontend)
- [Running tests](#running-tests)
- [Example GraphQL queries/mutations](#example-graphql-queriesmutations)
- [Known limitations](#known-limitations)
- [How I'd extend this](#how-id-extend-this)
- [A note on this environment](#a-note-on-this-environment)

---

## Project overview

Reporters raise tickets. Agents pick them up, comment, and resolve them. Every
ticket carries two SLA clocks — **first response** and **resolution** — whose
deadlines are calculated in business hours (Mon–Fri, 09:00–18:00, one
configured timezone), skipping weekends and configured public holidays. Each
clock is `ON_TRACK`, `AT_RISK` (>75% of budget consumed), or `BREACHED`
(deadline passed), and freezes permanently once the underlying event actually
happens (first non-reporter comment / ticket resolved) — a ticket that sits
resolved for a week can never retroactively become BREACHED.

## Tech stack

| Layer | Choice |
|---|---|
| Runtime | Node.js (works the same under Bun; see [setup](#setup-instructions)) |
| Language | TypeScript, strict mode, no `any` |
| API | GraphQL Yoga, **schema-first** (`.graphql` SDL files + separate resolvers) |
| Database | PostgreSQL |
| ORM | Prisma (migrations committed, no manual SQL edits) |
| Auth | argon2 password hashing + JWT |
| Frontend | React + TypeScript (Vite) |
| Tests | Vitest (unit + integration against real Postgres) |

## Architecture overview

```
src/
  graphql/
    schema/          # .graphql SDL files (schema-first) + schema builder
    resolvers/        # TS resolvers, kept thin — delegate to services
  services/
    ticket/            # ticket business logic + status-transition rules
    sla/               # the SLA engine (pure, framework-free, heavily tested)
    auth/              # registration / login
  repositories/         # all Prisma access lives here, nowhere else
  validation/            # server-side input validation
  auth/                   # JWT + password hashing, request-context building
  db/                      # Prisma client singleton
  errors.ts                 # typed AppError -> GraphQL error code mapping
  server.ts                  # Yoga HTTP server entrypoint

prisma/
  schema.prisma
  migrations/
  seed.ts

tests/
  unit/            # SLA engine + business logic, no DB required
  integration/     # real Postgres via Prisma, no mocking

frontend/          # separate Vite React+TS app
```

**Layering rule:** GraphQL resolvers never talk to Prisma directly and never
contain business logic. Resolvers → services → repositories → Prisma. The SLA
engine (`src/services/sla/`) has zero knowledge of GraphQL, Prisma, or
tickets — it only knows how to do business-hour arithmetic on `Date` objects,
which is what makes it trivial to unit test exhaustively.

## Database schema overview

Four models: `User`, `Ticket`, `Comment`, `Holiday`.

- **User**: `id, name, email (unique), passwordHash, role (REPORTER|AGENT), createdAt`.
- **Ticket**: `title, description, priority, status, reporter (FK), assignee (FK, nullable), createdAt, firstResponseAt, resolvedAt`, plus **persisted** `firstResponseDueAt` / `resolutionDueAt`.
  - The two due-date columns are a deliberate denormalization: they're
    computed once at ticket-creation time by the SLA engine and stored, so
    listing/filtering tickets doesn't need to re-run business-hour math for
    every row on every request. Live *state* (`ON_TRACK`/`AT_RISK`/`BREACHED`)
    is still computed on read, since it depends on "now".
  - Indexes on `status`, `priority`, `assigneeId`, `reporterId`, the compound
    `(status, priority)`, and both due-date columns, since those are exactly
    the fields the `tickets` query filters/sorts on.
- **Comment**: belongs to a `Ticket` and an `author` (`User`).
- **Holiday**: `date` (unique, date-only) + `name`.

Migration SQL is committed at `prisma/migrations/20260101000000_init/` (see
[note below](#a-note-on-this-environment) on how it was produced).

## SLA calculation approach

Isolated entirely in `src/services/sla/`:

- **`businessHours.ts`** — pure business-hour arithmetic. Business hours are
  Mon–Fri 09:00–18:00 in one configured IANA timezone (`BUSINESS_TIMEZONE`).
  Two primitives:
  - `addBusinessMinutes(start, minutes, tz, holidays)` — moves a UTC instant
    forward by N business minutes, skipping nights/weekends/holidays. This is
    what computes a due date.
  - `businessMinutesBetween(start, end, tz, holidays)` — measures elapsed
    business minutes between two instants. Used to compute "% of budget
    consumed" for the ON_TRACK/AT_RISK boundary.
  - Timezone conversion uses `Intl.DateTimeFormat` directly (no date library
    dependency), with a two-pass fixed-point offset resolution so it's
    correct across DST as well as fixed-offset zones.
- **`policies.ts`** — the default SLA budgets from the spec (URGENT 1h/4h,
  HIGH 4h/24h, MEDIUM 8h/48h, LOW 24h/72h), expressed in business minutes.
- **`slaEngine.ts`** — ties the above together:
  - `computeDueAt` — due date for one clock.
  - `computeClockState` — resolves ON_TRACK / AT_RISK / BREACHED for one
    clock, respecting the freeze rule below.
  - `computeTicketSla` — both clocks for a ticket at once; this is the single
    function resolvers call (via the `Ticket.sla` field resolver).

**SLA state boundary:** 0%–75% of budget consumed → `ON_TRACK` (inclusive);
`>75%` → `AT_RISK`. Exactly 75.000% is `ON_TRACK`. Once "now" (or the
completion timestamp, if frozen) is at or past the due date → `BREACHED`.

**Clock freezing:** `firstResponseAt` is set the moment the first comment from
someone other than the reporter is posted; `resolvedAt` is set the moment a
ticket moves to `RESOLVED`. Once either is set, that clock's state is
evaluated **once**, against the completion timestamp, and never
re-evaluated against "now" again — so it can never drift into `BREACHED`
later. If the event happened after the due date had already passed, the
clock freezes as `BREACHED` (correctly — it *was* breached at that moment).

**Holidays** are plain calendar dates (`@db.Date`). We deliberately read their
UTC Y/M/D components directly rather than reinterpreting them through the
business timezone, since a holiday is a calendar date, not an instant —
running it through a timezone offset could roll it onto the adjacent day for
timezones with a negative UTC offset.

All of the spec's required edge cases are covered by unit tests — see
[Running tests](#running-tests).

## Status transition rules

```
OPEN ──────▶ IN_PROGRESS ──────▶ RESOLVED ──────▶ CLOSED
  ▲                 │                  │              │
  └─────────────────┴──────────────────┴──────────────┘
                  (explicit reopen, from any of the three)
```

- Linear happy path: `OPEN → IN_PROGRESS → RESOLVED → CLOSED`.
- `IN_PROGRESS`, `RESOLVED`, and `CLOSED` can all be **explicitly reopened**
  back to `OPEN` — reopening clears `resolvedAt` (the resolution SLA clock
  becomes active again) but never clears `firstResponseAt` (first response is
  a one-time fact about the comment thread, not something that un-happens).
- `CLOSED` can **never** jump directly to `IN_PROGRESS` or `RESOLVED` — it
  must go through `OPEN` first. This is the exact case called out in the
  spec.
- Setting the same status as current (`X → X`) is rejected as an invalid
  transition.
- Enforced in `src/services/ticket/statusTransitions.ts`, called from
  `ticketService.changeStatus`, so it can never be bypassed by a resolver.
  Rejected transitions return `INVALID_STATUS_TRANSITION`.

## Authentication approach

- Passwords hashed with **argon2** (never stored/logged in plain text).
- `login`/`register` issue a JWT (`JWT_SECRET`, 7-day expiry) containing the
  user id and role.
- The client sends `Authorization: Bearer <token>`; `buildContext` in
  `src/auth/context.ts` verifies it per-request and loads the current user.
- Authorization is enforced **server-side only**, in the resolver layer via
  `requireUser` (any authenticated user) / `requireAgent` (must have role
  `AGENT`) — never trusted from the client:
  - Any authenticated user can create tickets and comment.
  - Only agents can assign tickets, change ticket status, or resolve tickets.
- Anyone can register as either role for this take-home (`register` accepts
  `role` directly) — a comment in `authService` marks where you'd lock this
  down (e.g. invite-only agent accounts) in production.

## Environment variables

Backend (`.env`, see `.env.example`):

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `JWT_SECRET` | Secret used to sign JWTs |
| `BUSINESS_TIMEZONE` | IANA timezone business hours are evaluated in (default `Asia/Kolkata`) |
| `PORT` | Yoga server port (default `4000`) |

Frontend (`frontend/.env`, see `frontend/.env.example`):

| Variable | Purpose |
|---|---|
| `VITE_GRAPHQL_URL` | GraphQL endpoint the frontend talks to (default `http://localhost:4000/graphql`) |

## Setup instructions

```bash
git clone <this-repo-url>
cd sla-tracker
cp .env.example .env
docker compose up -d          # starts Postgres
npm install
npm run gendb                 # prisma generate + prisma migrate deploy
npm run seed                  # seeds demo users, holiday, and tickets
npm run dev                   # starts the GraphQL Yoga server on :4000

# in a second terminal
cd frontend
cp .env.example .env
npm install
npm run dev                   # starts the Vite dev server (usually :5173)
```

If you use Bun instead of Node, the equivalent is `bun install`, `bun run
gendb`, `bun run dev` — the `package.json` scripts are runtime-agnostic.

## Seed data

`npm run seed` creates:

```
Users
├── reporter@example.com   (REPORTER, password: password123)
├── agent@example.com      (AGENT,    password: password123)
└── agent2@example.com     (AGENT,    password: password123)

Tickets (one per priority)
├── URGENT — "Payment gateway returning 500 errors" (assigned, in progress, has first response)
├── HIGH   — "Login page throws error on Safari"
├── MEDIUM — "Dashboard chart labels overlap on mobile"
└── LOW    — "Typo in welcome email subject line"

Holidays
└── 2026-10-02 — Gandhi Jayanti
```

## Running the backend

```bash
npm run dev     # tsx watch — auto-restarts on change
npm run build   # tsc build to dist/
npm start       # runs the built server
```

GraphQL endpoint + interactive explorer: `http://localhost:4000/graphql`.

## Running the frontend

```bash
cd frontend
npm run dev      # Vite dev server
npm run build    # production build to frontend/dist/
```

## Running tests

```bash
npm run test:unit          # SLA engine + business logic — no DB required
npm run test:integration   # requires a running Postgres (docker compose up -d)
npm run test:all           # both
```

Unit tests cover every edge case called out in the spec: normal weekday math,
pre-/post-business-hours ticket creation, weekends, the Friday-17:59 "only one
minute counts" case, holidays, weekend+holiday combinations, multi-day spans,
AT_RISK/BREACHED thresholds, and a completed SLA that must never later become
BREACHED.

The integration test (`tests/integration/ticket.integration.test.ts`) runs
against a real Postgres via Prisma — nothing is mocked. It exercises: create
ticket → reporter comment (must not count) → agent comment (first response) →
verify `firstResponseAt` → verify a second agent comment doesn't move it →
verify persisted SLA due dates match the engine's own calculation. A second
test exercises status-transition enforcement and non-agent assignment
rejection against the real DB.

## Example GraphQL queries/mutations

```graphql
mutation Register {
  register(name: "Dana Reporter", email: "dana@example.com", password: "password123", role: REPORTER) {
    token
    user { id name role }
  }
}

mutation CreateTicket {
  createTicket(title: "Checkout button unresponsive", description: "Click does nothing on mobile Safari.", priority: HIGH) {
    id
    status
    sla { firstResponseDueAt resolutionDueAt firstResponseState resolutionState firstResponseRemainingMinutes }
  }
}

query TicketList {
  tickets(status: OPEN, slaState: AT_RISK, take: 20) {
    nodes {
      id
      title
      priority
      status
      assignee { name }
      sla { firstResponseState resolutionState resolutionRemainingMinutes }
    }
    pageInfo { hasNextPage endCursor }
  }
}

mutation AssignAndProgress {
  assignTicket(ticketId: "TICKET_ID", assigneeId: "AGENT_ID") { id assignee { name } }
}

mutation Respond {
  addComment(ticketId: "TICKET_ID", content: "On it — investigating now.") {
    id
    createdAt
  }
}

mutation Resolve {
  resolveTicket(ticketId: "TICKET_ID") {
    id
    status
    resolvedAt
    sla { resolutionState }
  }
}

query Dashboard {
  dashboard { openTickets inProgressTickets atRiskTickets breachedTickets }
}
```

## Known limitations

- **`slaState` filtering is app-layer, not SQL.** Because SLA state depends
  on business-hour math against an arbitrary holiday calendar, it isn't
  expressible as a plain SQL predicate. `tickets(slaState: ...)` currently
  scans matching tickets in the service layer and paginates in memory. Fine
  at take-home scale; at real volume this would move to a materialized
  "current SLA state" column recomputed on a schedule and on every
  clock-changing event (comment added, ticket resolved).
- **Holiday set is reloaded once per GraphQL request** (cached across all
  resolvers within that request via context), not cached across requests. A
  short-TTL in-memory cache would be a trivial follow-up.
- **No rate limiting, no audit log, no notifications** — out of scope per the
  assignment, listed under bonus/extension ideas below.
- **`register` allows self-service AGENT signup** for demo convenience; a
  real deployment would gate agent-role creation behind an invite or admin
  action.

## How I'd extend this

- SLA pause while `WAITING_ON_CUSTOMER` (a third ticket state that stops both
  clocks without breaching them).
- Escalation rules + notifications (email/Slack) when a ticket crosses into
  AT_RISK or BREACHED.
- Per-team business-hour calendars instead of one global timezone.
- Audit log for status/assignee changes (who changed what, when).
- Agent performance metrics (average first-response time, resolution rate).
- Recurring holidays (e.g. "every Dec 25") instead of one-off dates.
- Materialized SLA-state column + background job, to make `slaState`
  filtering a real SQL predicate at scale.
- Live-updating countdowns on the frontend via polling or a subscription.

## A note on this environment

This repository was built in a sandboxed development environment without
outbound network access to `binaries.prisma.sh`, which Prisma's CLI needs to
download its query-engine binary for `prisma generate` / `prisma migrate
dev`. Local PostgreSQL *is* available in this sandbox and was used to
hand-verify the migration SQL applies cleanly (`psql -f
prisma/migrations/20260101000000_init/migration.sql` succeeds against a fresh
database). The migration file was authored to match `schema.prisma` exactly,
following Prisma's standard generated-migration format.

Everything else was fully exercised in this environment:
- The **SLA engine** (the core deliverable) has 25 passing unit tests,
  including every edge case listed in the spec.
- The **frontend** typechecks and builds cleanly (`tsc -b && vite build`).
- The **backend** typechecks cleanly under `strict` mode + `noUncheckedIndexedAccess`
  with zero `any` — the only remaining `tsc` errors, when run in this sandbox,
  are `@prisma/client` reporting its stub (unresolvable without the engine
  binary above); running `npm run gendb` in an environment with normal
  internet access resolves these immediately, and the integration test
  becomes runnable at that point.

In your own environment (with normal internet access), `npm run gendb &&
npm run seed && npm run test:all` will generate the real Prisma client, apply
the committed migration, seed the database, and run the full test suite
including the integration test end-to-end.
