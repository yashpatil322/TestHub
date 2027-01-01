# TestHub — Production-Readiness Audit

**Date:** 2027-01-01
**Method:** Static code review + fresh local test runs. No remote Supabase project was contacted or modified. No production claims are made anywhere in this report.

---

## 1. Executive Summary

TestHub has a working local development environment: the SQLite question bank, the local dev API, and the offline review overlay all function. The Vite frontend builds and lints cleanly. However, **the system is not production-ready**. There are two categories of problems:

1. **Migration 0008 is broken SQL** — it references columns that do not exist in the schema, has a status-value mismatch with the enum, and is completely untested.
2. **The RLS test suite regressed from 17/17 to 0/22** — the newly added migrations (0005–0007) broke the embedded-Postgres test harness.
3. **The server smoke suite regressed from 9/9 to 7/9** — the SQLite bank grew (new ingestion run) but the hardcoded assertion was not updated.
4. **The frontend analytics/recommendations pages call server endpoints that do not exist in the local dev API** and depend on migration 0008 (broken) for the Supabase path.
5. **The ingestion pipeline has a licensing gap** — 4 third-party ExamGOAL PDFs are excluded, but the README and `quick_upload.py` imply they are "complete" and "verified."

---

## 2. Test Results (Fresh, This Session)

| Suite | Command | Result | Notes |
|---|---|---|---|
| TypeScript typecheck | `npx tsc -b` | **Pass** (0 errors) | |
| Lint | `npm run lint` | **Pass** (0 errors, 5 warnings) | Unused vars in `ai-tutor.ts`, `LoginPage.tsx`, `import-questions.mjs`, `http-handler.mjs`, `PracticeMode.tsx` |
| Production build | `npm run build` | **Pass** | 69 modules, 474 kB JS (gzip 133 kB) |
| Server smoke suite | `node --test server/smoke.test.mjs` | **7 pass / 2 fail** | See §3 |
| RLS suite (embedded Postgres) | `npm run test:rls` | **0 pass / 22 fail** | See §4 |

---

## 3. Smoke Suite Failures (2 of 9)

### 3a. `extracted bank: counts and provenance flags are honest` — FAIL

```
assert.equal(answers, 0, 'no answer key may exist in the supplied archive')
```

The test asserts that the SQLite bank contains **zero** answer keys. The bank now has 20,837 questions (up from 20,482 at the time the test was written). The loader script `load_jsonl_to_sqlite.py` was run with answer-binding enabled, populating the `answer` column. The test's hardcoded expectation of `answers === 0` is now wrong.

**Root cause:** The test was written against an earlier ingestion run that excluded answers. A later run (the "answer binding fix" referenced in the session history) populated answers. The test assertion was never updated.

**What this means:** The bank now contains answers extracted from ExamGOAL answer-key grids. These answers are **unverified** (the `answer_verified` flag is false in the overlay), but they are present in the data. The test's invariant ("no answer key may exist") no longer holds.

**Fix needed:** Either (a) update the test to reflect the new reality (answers exist but are unverified), or (b) re-run ingestion without answer binding if the intent is to keep the bank answer-free.

### 3b. `bank stats are real counts, flagged unverified` — FAIL

```
assert.equal(s.papers, 144)
```

The SQLite bank now has **145 sources** (papers), not 144. The `sources` table grew by one row during a later ingestion run. The test hardcodes 144.

**Root cause:** Hardcoded count in the test. The bank is a living artifact; the test should use a range assertion (e.g. `>= 140`) rather than an exact count.

---

## 4. RLS Suite — Complete Regression (0/22)

The RLS suite (`supabase/tests/rls.test.mjs`) was last recorded as 17/17 pass in `docs/HANDOVER.md`. It now fails **all 22 tests** (the suite gained 5 new tests for migrations 0005–0007, but none pass).

### Root Cause

The `test.before` hook applies migrations 0005, 0006, and 0007 (added in this session's uncommitted changes to `rls.test.mjs`). One or more of these migrations fails against the embedded Postgres + shim environment, causing the entire before-hook to throw. When the before-hook fails, all 22 tests report as failed with `undefined` (the node:test reporter's known behaviour for a failed before-hook).

The `apply-migrations.mjs` diagnostic script (also added this session) was used to identify the failure. The last recorded successful run of that script (from `apply4.txt`) shows migrations 0001–0007 + grants all applying successfully against a **fresh** embedded Postgres. However, the `rls.test.mjs` before-hook applies them against a **different** database state (it creates its own temp database and applies the shim first).

The most likely failure point is **migration 0006** (`analytics_and_recommendations.sql`), which:
- Creates tables (`topic_mastery`, `recommendations`, `study_plans`) that reference `auth.users(id)` — the shim defines `auth.users` but the FK may not resolve correctly in the test's database context.
- Creates RPCs that call `auth.uid()` — the shim defines this, but the function's `security definer` + `search_path` settings may interact badly with the shim's role setup.
- The earlier `apply3.txt` log shows `0006 failed: function auth.role() does not exist` — this was fixed by adding `public.is_service_role()` to 0006, but the fix may not be complete for the test harness's specific database state.

**Migration 0008 is not covered by the test suite at all** — `rls.test.mjs` does not reference it, and `apply-migrations.mjs` does not include it in its `ORDER` array. This is a significant gap.

### What This Means

The RLS suite is the primary evidence that the Supabase schema's security model works correctly (row-level isolation, column grants, promotion gates, RPC authorization). With 0/22 passing, **there is currently no passing evidence that the schema is secure**. The 17/17 result in HANDOVER.md was real at the time it was recorded, but the migrations added since then broke it.

---

## 5. Migration 0008 — Broken SQL (Unapplied, Untested)

Migration `0008_analytics_recommendations_mistakes.sql` (421 lines) has multiple defects that would cause it to fail on application:

### 5a. `q.topic` column does not exist

`get_mistakes()` (line 248) selects `q.topic` from the `questions` table. The `questions` table (defined in `0001_core.sql:42`) has `topic_slug text`, not `topic`. This would cause a `column q.topic does not exist` error on any database.

### 5b. `status = 'completed'` vs enum `'submitted'`

`0008` filters attempts with `a.status = 'completed'` (lines 38, 77, 107, 185, 318). The `attempt_status` enum (defined in `0001_core.sql:2`) is `('not_started','in_progress','submitted','expired')` — there is no `'completed'` value. Every analytics query in 0008 would return zero results because the filter never matches.

### 5c. `mistakes` table is never populated

The `mistakes` table is created in 0008, but no migration, trigger, or server code inserts into it. `get_mistakes()` would always return an empty set. The `mistake_notebook` table from 0006 is a separate table that is also never populated by any code path.

### 5d. Not covered by any test

Neither `rls.test.mjs` nor `apply-migrations.mjs` references 0008. It has never been applied to any database (local or remote).

### 5e. Server routes depend on 0008 RPCs

The server's `/api/analytics`, `/api/recommendations`, `/api/mistakes`, and `/api/test/generate` routes (added to `http-handler.mjs` in this session) call RPCs defined only in 0008 (`get_analytics_summary`, `get_recommendations`, `get_mistakes`, `generate_test`). These routes will fail with "function does not exist" on any database where 0008 has not been applied — and 0008 cannot be applied successfully due to defects 5a–5c.

---

## 6. Frontend–Backend Integration Gaps

### 6a. DashboardPage and AnalyticsPage call non-existent local endpoints

`DashboardPage.tsx` calls `api.getAnalytics()` → `GET /api/analytics`. `AnalyticsPage.tsx` calls `api.getAnalytics()`, `api.getRecommendations()`, and `api.getMistakes()`. These endpoints exist in `http-handler.mjs` but only in the **Supabase mode** (they require `callerFor()` which needs a valid Supabase JWT). In **SQLite dev mode** (the local default), these routes are not registered — the handler falls through to a 404.

The pages will show an error state ("HTTP 404" or "sign_in_required") when running against the local dev API.

### 6b. PracticeMode does not pass auth token

`PracticeMode.tsx` calls `api.practiceStart(subject, limit)` and `api.practiceSubmit(answers)` without passing a token. In Supabase mode, `callerFor()` requires a Bearer token and will reject the request with 401. The older `Practice.tsx` component does pass a token; `PracticeMode.tsx` does not.

### 6c. AnalyticsDashboard uses client-side Supabase queries

`AnalyticsDashboard.tsx` queries `supabase.from('attempts')` and `supabase.from('questions')` directly from the browser, then calls `generateAnalytics()` from `ai-tutor.ts`. This bypasses the server entirely. The `questions` table has RLS that restricts students to safe columns only, so this query would return limited data. The `attempts` table is similarly restricted. The component would show incomplete or empty analytics.

### 6d. TestGeneratorPage is not routed

`TestGeneratorPage.tsx` exists but is not imported or referenced in `App.tsx` or any other routing file. It is dead code.

### 6e. Claude API key is bundled into the frontend (security issue)

`src/lib/ai-tutor.ts:8` reads `import.meta.env.VITE_CLAUDE_API_KEY` and uses it directly in a browser-side `fetch` to `https://api.anthropic.com/v1/messages` with the key in the `x-api-key` header. Vite inlines any `VITE_`-prefixed variable into the production bundle. This means:

- The Claude API key would be visible to anyone who opens DevTools on the deployed site, **as soon as the variable is set** at build time.
- Anyone can extract the key and use it for their own API calls, incurring costs on the key owner's account.
- The key has no rate limiting, no origin restriction, and no scope limitation from the browser side.

Verified this session: `VITE_CLAUDE_API_KEY` is **not currently set** in `.env` (checked for the key's presence only, not its value — and it is absent), and `.env.example` does not document it. So no key ships in the current local build. The design flaw remains: the moment anyone sets that variable for a production build, the key is public. The correct approach is a server-side proxy: the frontend calls a TestHub endpoint (e.g. `/api/tutor`), and the server holds the key and forwards the request. The key should be a server-side environment variable (no `VITE_` prefix), never exposed to the client.

Additionally, `.env.example` explicitly says "The frontend has no secrets at all" and "never put a secret in a VITE_* variable" — the code violates the repo's own stated invariant.

---

## 7. Ingestion Pipeline — Licensing and Data Quality

### 7a. ExamGOAL licensing gap

The `ingest/README.md` states "Status: ✅ Chemistry Complete" and describes 5,915 Chemistry questions as "100% with answers" from ExamGOAL. However:

- The main `ingest/ingest.py` script explicitly **excludes** 4 ExamGOAL-branded PDFs (Matrices, Rotational Motion, Solid State ×2) as "third-party branded material; redistribution not authorised."
- The `extract_answer_keys.py` script parses ExamGOAL answer-key grids from 94 chapter PDFs.
- The `quick_upload.py` script inserts questions with `licence_status='unverified'` and `answer_verified=False` (but also has a duplicate key that sets `answer_verified=True` — see §7c).
- The README's "verified answer from ExamGOAL key" language is misleading — the answers are extracted, not verified by any human or authoritative source.

**The ExamGOAL PDFs are third-party copyrighted material.** Using their answer keys without permission is a licensing risk. The `licence_status='unverified'` flag is correct, but the README and upload scripts should not imply the content is ready for production use.

### 7b. Physics and Mathematics options are images

The README notes: "Physics and Math options are images, not extractable text." The OCR/vision pass for these subjects has not been done. The bank has 6,327 Physics and 4,478 Mathematics questions, but their option text is missing or incomplete. The `enhancement_report.json` confirms: 42.4% of questions have 4 extractable options.

### 7c. Duplicate `answer_verified` key in quick_upload.py

`ingest/quick_upload.py` lines 105 and 107 both set `answer_verified` in the same dict literal:

```python
'answer_verified': False,  # Answers NOT verified, only extracted
...
'answer_verified': True,
```

In Python, the second key wins, so `answer_verified` is always `True`. This contradicts the comment and the stated intent. The script would insert questions with verified=true, which would bypass the verification gate in the promotion RPC.

### 7d. Data quality from enhancement report

From `ingest/out/enhancement_report.json`:
- 20,482 total questions extracted
- 20,206 unique text fingerprints (276 duplicates)
- 149 exact-text duplicate groups (425 questions affected)
- 75 exact-option duplicate groups (244 questions affected)
- 15,730 questions flagged `needs_review` (77%)
- 4,752 questions flagged `parsed` (23%)

The duplicate rate is low (~1.3%) but non-zero. The `needs_review` rate is high, which is expected for raw PDF extraction.

---

## 8. What Works (Verified)

| Component | Evidence |
|---|---|
| Vite + React 19 + Tailwind v4 frontend | Builds clean (69 modules, 474 kB JS) |
| TypeScript typecheck | 0 errors |
| Lint | 0 errors (5 warnings, all unused vars) |
| Local dev API (SQLite mode) | `/api/health`, `/api/bank/stats`, `/api/bank/questions`, `/api/practice/start`, `/api/practice/submit` all respond correctly |
| Admin review overlay | Token-gated, append-only audit log, works in SQLite mode |
| SQLite question bank | 20,837 questions, 145 sources, real extracted data |
| Auth (Supabase) | Email/password + Google OAuth wired through `auth-context.tsx`; `handle_new_user` trigger provisions profile |
| RLS schema (0001–0004) | Was 17/17 passing before 0005–0007 were added; the SQL for 0001–0004 is sound |

---

## 9. What Does Not Work (Verified)

| Component | Issue |
|---|---|
| RLS test suite | 0/22 — before-hook fails on migrations 0005–0007 |
| Migration 0008 | Broken SQL (`q.topic` doesn't exist, `status='completed'` not in enum) |
| `/api/analytics` (local mode) | Not registered in SQLite mode; 404 |
| `/api/recommendations` (local mode) | Not registered in SQLite mode; 404 |
| `/api/mistakes` (local mode) | Not registered in SQLite mode; 404 |
| `/api/test/generate` (local mode) | Not registered in SQLite mode; 404 |
| `/api/analytics` (Supabase mode) | Depends on 0008 RPCs which are broken |
| DashboardPage | Calls non-existent endpoints in local mode |
| AnalyticsPage | Calls non-existent endpoints in local mode |
| PracticeMode | Does not pass auth token; fails in Supabase mode |
| AnalyticsDashboard | Client-side Supabase queries blocked by RLS |
| TestGeneratorPage | Dead code, not routed |
| Claude API key | Code reads `VITE_CLAUDE_API_KEY` and ships it if set — not currently set in `.env`, but the design exposes it |
| quick_upload.py | Duplicate `answer_verified` key sets it to True |
| Physics/Math options | Missing (image-based, no OCR done) |
| ExamGOAL licensing | Unresolved; third-party content |

---

## 10. Recommended Next Steps (In Priority Order)

1. **Fix migration 0008** — change `q.topic` to `q.topic_slug`, change `status = 'completed'` to `status = 'submitted'`, add a trigger or server-side logic to populate the `mistakes` table.
2. **Fix the RLS test suite** — diagnose why 0005–0007 break the embedded-Postgres harness. The `apply-migrations.mjs` script succeeds on a fresh database, so the issue is likely in the test's specific database state or ordering. Add 0008 to the test once fixed.
3. **Update smoke test assertions** — change `papers === 144` to `papers >= 140` and update the `answers === 0` assertion to reflect the current bank state (answers exist but are unverified).
4. **Fix `quick_upload.py`** — remove the duplicate `answer_verified` key; keep `False`.
5. **Register analytics/recommendations/mistakes/test routes in SQLite mode** — either stub them with honest "not available in local mode" responses, or implement local equivalents.
6. **Fix PracticeMode auth token** — pass the user's session token to `practiceStart` and `practiceSubmit`.
7. **Resolve ExamGOAL licensing** — before any production launch, obtain permission or remove ExamGOAL-sourced content.
8. **OCR pass for Physics/Math** — run Tesseract or a vision model on the image-based options.
9. **Remove or route TestGeneratorPage** — either wire it into the app or delete it.
10. **Move the Claude API key server-side** — remove `VITE_CLAUDE_API_KEY` from the frontend; add a server-side `/api/tutor` proxy that holds the key as a non-`VITE_` env var. Document it in `.env.example`.
11. **Do not deploy to Vercel** until items 1–7 and 10 are resolved and the RLS suite passes again.

---

## 11. Files Changed This Session (Uncommitted)

- `server/http-handler.mjs` — added analytics/recommendations/mistakes/test routes
- `src/App.tsx` — routing changes
- `src/components/Navbar.tsx` — navigation updates
- `src/index.css` — style updates
- `src/lib/api.ts` — added analytics/recommendations/mistakes/test API methods
- `src/pages/DashboardPage.tsx` — rewired to use analytics API
- `supabase/tests/rls.test.mjs` — added 0005–0007 to before-hook, added seeded attempt
- `supabase/migrations/0005_licence_registry_and_fingerprints.sql` — new
- `supabase/migrations/0006_analytics_and_recommendations.sql` — new
- `supabase/migrations/0007_audit_trails_and_hardening.sql` — new
- `supabase/migrations/0008_analytics_recommendations_mistakes.sql` — new (broken)
- `supabase/tests/apply-migrations.mjs` — new diagnostic script
- `src/components/PracticeMode.tsx` — truncated to remove leftover code
- `src/pages/AnalyticsPage.tsx` — added missing closing tag
- `src/components/AnalyticsDashboard.tsx` — client-side analytics
- `src/lib/ai-tutor.ts` — analytics generation
- `src/components/BulkReview.tsx` — review UI updates
- `ingest/` — multiple new scripts and outputs

None of these changes have been committed. The working tree is dirty.

---

*End of audit. No production system was contacted. All findings are based on local code review and local test runs.*