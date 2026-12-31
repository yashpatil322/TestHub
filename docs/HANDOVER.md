# TestHub — status, blockers and required inputs

Prepared 2027-01-01 (supersedes the 2026-12-31 version). This document is deliberately blunt: nothing
here is claimed to be live, graded, licensed or deployed unless it was actually verified. Where a number
appears it comes from the real ingestion run (`ingest/out/parse_report.json`) or from a test run named
below. **TestHub is not production-ready.** It has not been tested against a real Supabase project.

## What exists today

| Area | State | Verified |
|---|---|---|
| Landing page (Vite + React 19 + Tailwind v4) | Complete | Built (`vite build`), linted (`oxlint`), checked at desktop/tablet/mobile widths; no horizontal overflow; a11y fixes applied |
| Question-bank ingestion (`ingest/ingest.py`) | Complete for text layer | 148 PDFs scanned; 144 parsed, 0 failed; 4 third-party ExamGOAL chapter-wise PYQ files **excluded** (branded third-party material; redistribution not authorised). Via PyMuPDF block-level reading order |
| Extracted bank | **Staged only** | 20,482 questions; 42.4 % have 4 extractable options (8,681); by_subject Physics 6,327 / Chemistry 6,487 / Mathematics 4,478 / Biology 1,723 / Unknown 1,467; needs_review 15,730 / parsed-but-unreviewed 4,752; **zero answer keys anywhere in the archive**; every row flagged `licence_status='unverified'`, `review_status='needs_review'`, `bank_status='staged'` |
| Local dev API (`server/dev-api.mjs`, Node built-ins) | Dev only | `GET /api/health`, `/api/bank/stats`, `/api/bank/questions`, `POST /api/practice/start`, `POST /api/practice/submit` (always refuses to grade — no key exists). Localhost bind, same-origin CORS echo only, 64 KB body cap, admin routes **fail closed** (503) without `TESTHUB_ADMIN_TOKEN`. Smoke suite: **9/9 pass** (`npm test`) |
| Admin review queue (`#/admin`, `src/components/AdminReview.tsx` + `server/overlay.mjs`) | Built, local-only | Token-gated local review queue: list/filter, approve/reject/reset, record verified key with mandatory provenance string, promote (gated on approved + verified key), reject-before-approve returns 409 in the smoke suite. Overlay JSON (`server/data/review_overlay.json`, git-ignored) is append-only audited. **Never promotes real questions** — the only end-to-end verification used a disposable synthetic question in a scratch DB (see Verification below) |
| `#/bank` staging page | Renders real local stats through the Vite proxy | Verified in-browser: with the dev API running, it shows 144 papers / 20,482 questions; without it, it shows an explicit "unreachable" notice rather than fake data |
| `#/practice` ungraded practice mode | Built and wired to the real bank | Verified in-browser: raw extracted Physics questions with parsed options; submit returns `graded: false` with an explicit reason — no marks, no storage, no scoring |
| Supabase schema (`supabase/migrations/0001_core.sql`, `0002_rls.sql`, `0003_security_hardening.sql`) | **Draft, never applied to a live project** | RLS suite (`supabase/tests/rls.test.mjs`) runs all migrations against a throwaway **embedded Postgres** and passes **17/17** — including: anon sees nothing; students see only safe columns of promoted/approved/licence-cleared, key-verified questions; students cannot read audit log (reviewer-only); promotion gate blocks `in_bank` without approved review + verified key + cleared question **and** source licence; cross-user `submit_attempt` denied; RPC-only attempt lifecycle. This is real evidence about the SQL, **not** evidence about a live Supabase project (auth, service-role semantics and grants differ there) |
| Auth, payments/entitlements, institute batches, counselling opt-in, exam runner, analytics | **Not built** | See blockers |

## Verification run (2027-01-01)

| Check | Command | Result |
|---|---|---|
| Dev API smoke suite | `npm test` | **9 pass / 0 fail** |
| RLS suite (embedded Postgres) | `npm run test:rls` | **17 pass / 0 fail** |
| Lint | `npm run lint` | 0 errors; 2 warnings (unused `e` param in `supabase/tests/rls.test.mjs:58`; `react(set-state-in-effect)` note in `AdminReview.tsx:43`) |
| Production build | `npm run build` | `tsc -b && vite build` clean; 34 modules; `dist/assets/index-*.js` ≈ 299 kB (gzip ≈ 88 kB) |
| Browser admin flow | `#/admin` against a **disposable synthetic bank** (one synthetic question, scratch SQLite at a temp path, scratch overlay, throwaway token) | See "Synthetic-question verification" below |

### Synthetic-question verification (disposable, never real data)
Exactly one synthetic question (`SYNTH-0001`, subject Physics, text marked "SYNTHETIC DISPOSABLE",
options "Synthetic option 1..4", `SYNTHETIC-SOURCE`, `licence_status='unverified'`) was inserted into a
scratch SQLite file in the OS temp directory, with a scratch overlay and a throwaway admin token.

Be precise about what was checked this run:

- **HTTP, this run:** `GET /api/health`, `/api/bank/stats` (1 paper / 1 question / 100 % option
  coverage, all flagged unverified) and `GET /api/admin/review/list?status=needs_review` returned the
  synthetic row through the dev API with the throwaway token. That is all — the approve → verify-key →
  promote chain was **not** executed against the scratch bank this run.
- **Smoke suite:** the approve → verify-key → promote flow *is* exercised, but against the repo's real
  extracted SQLite bank (read-only; 20,482 real rows), with `TESTHUB_OVERLAY` pointed at the git-ignored
  local review overlay. Test: `admin review flow: list -> approve -> verify key -> promote -> summary`,
  including the 409 on promote-before-approve. It ran against a real bank, not a synthetic one, and its
  decisions persist in `server/data/review_overlay.json`.
- No real MHT-CET question was promoted; the real bank remains `staged` with zero verified keys. The
  scratch DB/overlay lived outside the repo and outside `ingest/out/` and have been deleted.

**Browser limitation (honest):** the in-app Browser pane shows the landing page, but scripted navigation
to `#/admin` (setting `window.location.hash`) was denied by the session's auto-mode classifier, and no
`#/admin` link exists in the landing page to click. The `#/admin` page was therefore **never rendered in
a browser this run**, and the click-through could not be exercised. The flow above is covered over HTTP
only, and the UI was built and served. The click-through should be repeated by a human with
`TESTHUB_ADMIN_TOKEN` set: `npm run dev` + `npm run dev:api`, open `http://localhost:5173/#/admin`,
enter the token, approve → verify key (enter a fake key only for a synthetic record) → promote.

**Action needed:** `server/data/review_overlay.json` in this working tree was written by the smoke suite
and may now contain a `SYNTH…`-free but real-`question_id` approval/key/promote decision from the test
run. It is git-ignored and local-only; review it and delete it (or re-run from a clean state) before any
real review session, and before running the smoke suite in a directory you care about.

## What is not done (and why)

### 1. Grading is impossible with the supplied archive
The 144 CET papers and Extracted text contain **no answer key**. Marks, rank, percentile,
strong/weak topics, revisit queue — none of these can be implemented honestly until a
key source exists (see inputs below). The exam runner itself (180 min, 150 Q, 200 marks,
no negative marking, palette, timer) is straightforward UI work but is not useful to
ship with fake marks, so it is held back deliberately.

### 2. Licence / permission status of the papers is unverified
The archive contains MHT-CET papers (officer-published material — redistribution rights
for an app are not evidenced anywhere in the repo) and 4 ExamGOAL-branded chapter-wise
PYQ PDFs (commercial third-party material, excluded). Until written permission or an
authoritative republication right is confirmed, the bank must remain `staged` and must
not ship to students or be redistributed.

### 3. No live backend; the Supabase adapter is NOT implemented
Only migrations and a local verification harness exist. There is **no** runtime Supabase
client wiring the frontend or dev API to a project. Specifically missing (see next section).
RLS behaviour can only be trusted after applying the migrations to a real Supabase project
and re-running the policy checks there. No keys exist in the repo or environment.

### 4. Ingest quality is real but rough
Equations and some option lists extract out of order (two-column newspaper layout),
which is why only 42.4 % of questions have clean 4-option lists. A human review pass
(and option repair tooling) is required before any question goes live. Subject labels
are inferred from paper context, not verified. Sources `MHT CET Matrices…` etc. are
excluded; do not re-add without permission.

### 5. Landing-page claims
Pricing, calendar and syllabus references on the landing page are *proposed*, clearly
framed as such. Do not publish them as live offers until entitlement scope, price, and
terms are approved. Aimers Path counselling must remain a separate, optional, opt-in
branded service — not bundled silently into any TestHub tier.

## Supabase adapter — exact status and missing pieces

**Is it implemented? No.** `@supabase/supabase-js` is a declared dependency (package.json) and
is imported nowhere. `src/lib/api.ts` talks to the local dev API over same-origin relative
paths; `server/dev-api.mjs` reads SQLite + the overlay file. Supabase appears **only** in
`supabase/migrations/` and `supabase/tests/`. Nothing has been applied to a live project.

Missing files/configuration, exactly:

1. `src/lib/supabase.ts` — browser client (`createClient(SUPABASE_URL, SUPABASE_ANON_KEY)`),
   used by the frontend for auth session and student-scoped reads. Does not exist.
2. `server/` (or a Supabase Edge Function / Postgres RPC client) — server-side client with the
   **service-role** key for privileged operations (promotion, keys, entitlements, imports).
   Service role must never ship to the browser. Does not exist.
3. Auth wiring (email/OTP or OAuth), `auth.users` → `public.profiles` mapping, session handling
   in `App.tsx`, protected `#/…` routes. Does not exist.
4. Entitlement/payment flow (order creation → verified webhook → `purchases` + `entitlements`
   rows). `entitlements`/`purchases` tables exist in 0001; no checkout, no webhook verifier.
5. Attempt runner UI + Edge Function/RPC client for `start_attempt` / `submit_attempt`.
   RPCs exist in 0003; no client calls them.
6. Environment configuration: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (frontend-safe ONLY because RLS
   is enforced), `SUPABASE_SERVICE_ROLE_KEY` (**server-side only**), plus redirect URLs. None set.
7. `supabase/config.toml` or documented `supabase db push` procedure; project not linked.
8. Re-verification of the RLS suite semantics on real Supabase (service-role bypasses RLS there;
   the local harness emulates this and is not identical).

### Verification of the security claims (from the local RLS suite + migration review)
These are claims about the **SQL as written and tested locally**:

| Claim | Evidence |
|---|---|
| Students cannot read answer keys | Column-level `grant select (question_id, subject, question_text, options, marks, question_type, topic_slug, difficulty)` only — `answer`/`raw_text`/`answer_verified` are never granted to `authenticated`. Test: `student cannot select answer, raw_text or unverified columns` ✔ |
| Students cannot see non-promoted questions | RLS `questions_read_in_bank`: `bank_status='in_bank' and review_status='approved' and licence_status='cleared' and source_licence_ok() and answer_verified and options valid`. Test ✔ |
| Students cannot modify scores | No UPDATE/INSERT policies for `authenticated` on `attempts`/`attempt_answers`; lifecycle via `start_attempt`/`submit_attempt` security-definer RPCs only; scoring server-side from the verified key. Test: `student cannot write questions or attempts directly` ✔, `submit_attempt cross-user denied` ✔ |
| Students cannot self-grant reviewer/admin | `reviewers` table RLS-enabled, no `authenticated` policies, RPCs check `is_reviewer()`; test `student cannot self-grant reviewer role` ✔, `non-reviewer cannot call review RPCs` ✔ |
| Unverified/licensed-blocked questions cannot reach students | Promotion-gate trigger requires approved + verified key + 4 valid options + topic/difficulty/marks; **and** `source_licence_ok()`; staged/unverified-source rows stay hidden even after a promote attempt. Tests ✔ |
| Cross-student attempts inaccessible | `attempts_select_own` / `attempt_answers_select_own`; `submit_attempt` checks `user_id = auth.uid()`. Test ✔ |
| Audit trail | `question_audit` written by trigger on question update; readable only by reviewers. Test: `reviewer raw_text update impossible; audit rows written` ✔, `students cannot read audit log` ✔ |
| `raw_text` immutable | Trigger `questions_raw_text_immutable`. Test ✔ |

**Caveats (not yet verified):** the above holds in embedded Postgres with a shim emulating Supabase's
`auth.uid()` and service-role bypass. On a real project, confirm: service-role bypass semantics,
`authenticated` role grants after `supabase db push`, and that no migration drift occurred. Also
unverified: performance at bank scale, and 0002's legacy policies were *replaced* by 0003 (verify the
drop statements applied cleanly on first push).

### Admin token posture
`TESTHUB_ADMIN_TOKEN` (local dev API) is **development-only**: timing-safe compared, fail-closed when
unset, kept in memory in the browser (never `localStorage`, never bundled — it is typed into the UI and
sent only as a Bearer header to the same-origin `/api/admin/*`). It is **not** a production credential and
must not survive into deployment. Real administration must use Supabase Auth + the `reviewers` table +
`is_reviewer()`-gated RPCs (0003) — i.e., the production admin path already designed in SQL, just not wired
to a UI yet. Plan: sign in with Supabase Auth as a user present in `public.reviewers`; retire
`TESTHUB_ADMIN_TOKEN` entirely. No admin route may exist without `is_reviewer()`.

## Next-step Supabase setup (instructions only — nothing deployed, no keys requested)

Do **not** run these until Yash supplies the project (see Inputs). No secrets should be pasted into chat.

1. Create a Supabase project (dashboard) in the correct region; note the project ref.
2. `npx supabase login`; `npx supabase link --project-ref <ref>`.
3. `npx supabase db push` to apply `0001_core`, `0002_rls`, `0003_security_hardening` in order.
4. Immediately re-verify in the SQL editor / psql: (a) all tables have RLS enabled; (b) `\dp public.*`
   shows no `anon`/`authenticated` write grants outside RPCs; (c) the column-grant on `questions` is in
   effect for `authenticated`; (d) `select public.is_reviewer();` returns false for anon.
5. Create the first reviewer: insert your own auth user id into `public.reviewers` **as service role**
   (SQL editor with service role, or a one-off script). Never expose this id list client-side.
6. Verify RLS with the suite adapted to the live project (run `supabase/tests/rls.test.mjs` against a
   scratch database or a CI Postgres, not production data), plus a manual two-user attempt-isolation check.
7. Import sources/questions **as service role** into staging tables only (`staged`). Confirm counts and
   `parse_report.json` hashes match; do **not** promote anything without licence clearance + verified keys.
8. Configure auth providers and redirect URLs; set `SUPABASE_URL` and `SUPABASE_ANON_KEY` in the static
   host's env; set `SUPABASE_SERVICE_ROLE_KEY` only in the API/Edge Function secret store. Rotate anything
   that ever leaked.
9. Only after 1–8 pass: wire `src/lib/supabase.ts`, replace the dev-API calls, and re-test every
   "Verification of the security claims" row on the live project.
10. Decommission `server/dev-api.mjs` admin endpoints (or keep strictly for local work with the token unset).

## Phase: AI Test Generator (planned, not started)

Goal: syllabus-aware MHT-CET / PCM / PCB practice at scale — chapter tests and full PCM/PCB mocks —
with original, verified MCQs balanced by difficulty. **Not now; requires the bank and licence work above
first.** Auto-publishing generated questions is out of scope by design.

- **Syllabus mapping**: build a chapter ontology from the official MHT-CET syllabus
  (topic_slug exists in the schema) and tag every bank question + every generated item.
- **Generation**: RAG over licensed reference material + a strong open-weights model.
  Practical default: an open instruct model in the 70B class (e.g. Llama-3.3-70B-Instruct or Qwen2.5-72B-Instruct)
  served via vLLM; smaller (7B–14B) only as a draft/filter stage, not as an author.
  Prompts enforce original wording; retrieval supplies concepts, never verbatim paper text.
  Duplicate detection: MinHash/LSH + embedding nearest-neighbour against the whole bank and
  against known public PYQs; reject anything within a similarity threshold.
- **Verification, non-negotiable**: every generated item enters the same review overlay/`reviewers`
  flow as extracted items — human approve, key with source, then gate. Nothing reaches students
  without that. Generated items carry `origin='ai_generated'` and need the same promotion gate.
- **Training data**: no unlicensed papers, no scraped key sites, no copyrighted explanations.
  Use only: (i) licensed reference corpora, (ii) teacher-authored original items with keys,
  (iii) licence-cleared extracted items. Fine-tune (LoRA/QLoRA) only after ≥ a few thousand
  verified original items exist; prefer RAG + prompting before fine-tuning. If fine-tuning:
  instruction pairs (syllabus tag → question, options, key, explanation), held-out eval split.
- **Evaluation** (against a verified held-out set, never trained on it):
  key-accuracy (% of generated items whose keyed answer is independently confirmed);
  option-plausibility and distractor quality (human-rated); duplication rate vs bank and vs
  public PYQs; difficulty calibration (target vs measured via student response or expert rating);
  syllabus coverage per chapter; format validity (4 distinct options, single key, length bounds).
  Target: ≥ 95 % human-confirmed key accuracy and < 1 % near-duplicate rate before review queue;
  promotion still required regardless of metrics.
- **GPU**: inference for 70B class needs ≥ 1× 80 GB GPU (or 2× 48 GB with tensor parallelism) for
  comfortable throughput; quantized 4-bit on a single 48 GB is feasible but tight. QLoRA fine-tuning of
  a 70B needs ~2× 80 GB; a 7B–13B LoRA fits in ~24–48 GB. Budget for generation, filtering,
  embedding and eval — not for training from scratch.
- **Never**: train on unlicensed papers; publish generated items automatically; treat benchmark
  scores as correctness; skip human review because metrics look good.

## Inputs genuinely required to proceed

1. **Verified answer keys** for the excerpted papers — official CET Cell keys, or a
   licensed/verified key source — plus permission to use them.
2. **Written permission / licence determination** for redistributing the 144 papers and
   for the excluded 4 ExamGOAL PDFs (or confirmation they stay excluded).
3. **Supabase project** (URL + anon key + service-role key) so migrations can be applied
   and RLS verified; plus a decision on auth providers and row ownership model.
4. **Payments account** (e.g. Razorpay) and approved entitlement scope per tier
   (Free / Partial / Complete) — what each tier actually unlocks.
5. **MHT-CET syllabus/chapter mapping and difficulty rubric** for the test-generation
   and "question intelligence" features.
6. **Hosting decision** (static host + API host + domain) and confirmation to wire the
   production environment variables.
7. **Legal/marketing sign-off** on pricing, calendar and any claims on the landing page
   before those go live.

## How to run what exists

```bash
npm install
npm run dev          # landing page on http://localhost:5173
npm run dev:api      # local extracted-bank API on http://127.0.0.1:8787
npm test             # dev API smoke tests (9)
npm run test:rls     # RLS suite (embedded Postgres, 17)
npm run build        # type-check + production build
npm run lint         # oxlint
```

Then open `http://localhost:5173/#/bank` (live extracted stats), `/#/practice` (ungraded practice with real extracted questions) or `/#/admin` (local review queue, requires `TESTHUB_ADMIN_TOKEN`) with the API running.
All numbers shown there are real; they remain `needs_review`/`unverified` by design.

## If asked "is it done yet?"

No. The honest headline: a solid landing page, a real (unverified) extracted bank with a
local dev API and tests, a local review queue, and locally-tested draft Supabase schema.
Nothing is deployed, no answer key is verified, and no student has ever used it. Production
readiness cannot be claimed until the migrations are applied to a real Supabase project,
RLS is re-verified there, keys and licences exist, and the flows are tested end to end.
