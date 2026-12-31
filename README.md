# TestHub — MHT-CET practice, honestly built

Pre-launch. This repository contains a landing page, a local dev API over an extracted
(but **unverified**) MHT-CET question bank, a token-gated local admin review queue, and
**draft** Supabase migrations with a locally-tested RLS suite. Nothing here is deployed,
nothing is graded, and no answer key is claimed for any real paper. See
[docs/HANDOVER.md](docs/HANDOVER.md) for the blunt status, blockers and required inputs.

## Honesty contract

- The extracted bank (`ingest/out/`, git-ignored) is **read-only evidence**: 20,482 questions,
  zero answer keys, every row `needs_review` / `unverified` / `staged`.
- The local review overlay (`server/data/review_overlay.json`, git-ignored) records human
  decisions with an append-only audit log. Promotion to `in_bank` requires an approved
  review **and** a verified answer key with a recorded source. Grading stays refused.
- `.env`, `.env.*` and the extracted bank data are never committed.

## Stack

Vite + React 19 + TypeScript + Tailwind v4 (frontend) · Node built-ins dev API (`server/`) ·
PyMuPDF ingestion (`ingest/`) · Supabase Postgres + RLS (draft migrations, tested locally
against embedded Postgres).

## Quick start

```bash
npm install
npm run dev          # landing page on http://localhost:5173
npm run dev:api      # local extracted-bank API on http://127.0.0.1:8787
```

Open http://localhost:5173/#/bank (live extracted stats), /#/practice (ungraded practice)
or /#/admin (review queue, needs `TESTHUB_ADMIN_TOKEN`).

```bash
npm test             # dev API smoke tests (9)
npm run test:rls     # RLS suite against embedded Postgres (17)
npm run lint         # oxlint
npm run build        # type-check + production build
```

Copy `.env.example` to `.env` for local overrides. The only admin credential is the local
`TESTHUB_ADMIN_TOKEN`; it is development-only, kept in memory in the browser, never bundled,
and never leaves your machine. There is no production credential in this repo.

## Supabase (not deployed)

`supabase/migrations/` (0001 core, 0002 RLS, 0003 security hardening) are drafts. The RLS
suite in `supabase/tests/` runs them against a throwaway local Postgres and passes 17/17.
They have **not** been applied to a real Supabase project. Do not point the frontend at a
live project until migrations are applied, RLS is re-verified there, and keys exist.

## Layout

- `src/components/`, `src/App.tsx` — landing page, `/#/bank`, `/#/practice`, `/#/admin`
- `src/lib/api.ts` — typed client; same-origin via the Vite proxy; admin token held in memory
- `server/` — `dev-api.mjs` (local API), `overlay.mjs` (review decisions + audit), `db.mjs`
- `ingest/` — `ingest.py` + report; extracted bank is git-ignored
- `supabase/` — draft migrations + local RLS test harness
- `docs/HANDOVER.md` — status, blockers, required inputs, roadmap (incl. AI generator phase)
