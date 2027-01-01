# Supabase Migration Status Report

**Verified: 2027-01-01** (replaces the pre-verification 2027-01-01 draft)

## Bottom line — live project is NOT migrated

Live project: `https://hezbdirwlotspblerxza.supabase.co`

Read-only probe with the anon key (no writes, no schema cache leakage beyond table/RPC existence):

| Object | Live status |
|---|---|
| `topic_mastery`, `recommendations`, `mistake_notebook` (0006) | missing (`PGRST205`) |
| `source_licences`, `question_fingerprints` (0005) | missing (`PGRST205`) |
| `operation_audit` (0007) | missing (`PGRST205`) |
| `is_service_role()` (0006) | missing (`PGRST202`) |
| `get_analytics_summary` / `get_recommendations` / `get_mistakes` / `generate_test` (0008) | missing (`PGRST202`) |
| `attempts` table (0001) | present, but `permission denied` for anon (RLS deny-by-default) — expected |
| `review_queue` / `review_summary` (0004) | present (`42501` for anon) — i.e. **through 0004 applied** |

**DO NOT mark migrations as applied for 0005/0006/0007/0008.** `DEPLOYMENT_CHECKLIST.md` line 6 ("8 migrations applied") is stale/aspirational, not measured.

Deployed `/api/health` on the Supabase project returns `401 No API key found` (it's the PostgREST root, not the Vercel dev API) — there is no public deployment of the Node API in sight from here. Locally run with `npm run dev:api`.

## Local verification — all 9 migrations apply clean on fresh Postgres

`node supabase/tests/apply-migrations.mjs` (EmbeddedPostgres, scratch DB, not persisted):

```
shim.sql ok, 0001..0008 ok, grants.sql ok
public tables: attempt_answers, attempts, batch_members, batches, consents,
entitlements, import_runs, mistake_notebook, operation_audit, profiles,
purchases, question_audit, question_families, question_family_members,
question_fingerprints, questions, rate_limits, recommendations, reviewers,
source_licences, sources, study_plans, topic_mastery
```

`node supabase/tests/rls.test.mjs`: **28/28 pass** (was 26; includes the new `get_analytics_summary` / `get_recommendations` / `get_mistakes` / `mark_mistake_reviewed` / `generate_test` coverage and the weak-topics path).

`npm test` (server smoke): **9/9 pass**. The two previously failing assertions were stale literals from before the uncommitted local bank rebuild (`ingest/out/testhub.db`, git-ignored): bank now holds 145 papers / 20,837 questions instead of 144 / 20,482, and the 355 intentional `examoal` Chemistry rows carry answers. The smoke test now asserts parity with the on-disk DB and provenance invariants (answer keys only on origin `examoal`, always `needs_review`/`staged`/`unverified`) instead of hardcoded counts or a blanket `answers = 0`.

## What is not done — applying to the live project

Applying live requires access we don't currently have:

- `SUPABASE_SERVICE_ROLE_KEY` is **empty** in `.env` (only `URL`/`ANON_KEY` set).
- No Supabase CLI on PATH, no `supabase` dir linked to the project, no database connection string / password in `.env`.
- Only path without new credentials: run the four files in order in the Supabase dashboard **SQL Editor** (0005 → 0006 → 0007 → 0008). They must be applied in order; 0008 depends on 0006 (`topic_mastery`, `recommendations`, `mistake_notebook`) and 0007 (`validate_test_config`, audit helpers).

The 0008 file had two SQL bugs fixed and is verified only against embedded Postgres; it has never executed against the live project.

## Risk notes before applying live

- **Do not** `supabase db push` (or run files by hand) against live without confirming the project doesn't already have a divergent `topic_mastery` / `recommendations` schema from a prior partial apply — the read-only probe says those tables are absent, so 0005→0008 should apply cleanly on a through-0004 project, but confirm there are no partial hand edits in the live `recorded_migrations`/Dashboard.
- 0008 adds `SECURITY DEFINER` functions granted to `authenticated` only; anon must get `PGRST202` / `42501`. Verify post-apply with the probe commands below (no writes).
- After apply, the Analytics/Generator frontend and the dev API still need `SUPABASE_SERVICE_ROLE_KEY` set server-side for any service-role path; marketing/anon pages keep working off anon + row-level policies.

## Post-apply verification (read-only; run with `SUPABASE_SERVICE_ROLE_KEY` set, or dashboard SQL Editor)

```sql
select table_name from information_schema.tables
where table_schema='public'
  and table_name in ('source_licences','question_fingerprints','topic_mastery','recommendations','operation_audit','mistake_notebook')
order by 1;
-- expect 6 rows
```

```sql
select proname from pg_proc
where proname in ('get_analytics_summary','get_recommendations','get_mistakes','mark_mistake_reviewed','generate_test','is_service_role');
-- expect 6 rows
```
