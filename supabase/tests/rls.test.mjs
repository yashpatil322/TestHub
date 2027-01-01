// Local RLS/migration tests on a real embedded Postgres (real binaries, local port, trust auth).
// Applies shim -> 0001 -> 0002 -> 0003 -> 0004 -> 0005 -> 0006 -> 0007 -> 0008 -> grants,
// seeds synthetic fixtures, then exercises the policy + RPC surface as anon, student A,
// student B, reviewer and admin.
// This validates the migration as it exists in the repo; it does NOT touch any remote project.
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const migDir = path.join(root, 'supabase', 'migrations')
const shDir = path.join(root, 'supabase', 'tests')

const STUDENT_A = '11111111-1111-4111-8111-111111111111'
const STUDENT_B = '22222222-2222-4222-8222-222222222222'
const REVIEWER  = '33333333-3333-4333-8333-333333333333'
const STUDENT_C = '44444444-4444-4444-8444-444444444444' // inserted via trigger path

let pgServer, basePort = 55990 + (process.pid % 1000)
let adminPool

const readSql = (f) => fs.readFileSync(f, 'utf8')

// Run fn as a given role with auth.uid() = uid (null = anonymous).
// Uses session-level SET ROLE + autocommit (no wrapping transaction) so that expected
// statement errors do not poison later statements. Tests clean up after themselves where they mutate.
const as = async (uid, role, fn) => {
  const client = new pg.Client({ host: '127.0.0.1', port: basePort, database: 'testhub_test', user: 'test_user' })
  await client.connect()
  try {
    const claims = uid ? JSON.stringify({ sub: uid }) : ''
    await client.query(`set role ${role}`)
    // session-level GUC; quoted safely (values are test-controlled UUIDs/JSON)
    await client.query(`set request.jwt.claims = '${claims}'`)
    return await fn(client)
  } finally {
    try { await client.query('reset role') } catch { /* ignore */ }
    try { await client.query('reset request.jwt.claims') } catch { /* ignore */ }
    await client.end()
  }
}

const sql = (f) => adminPool.query(readSql(f)).catch((err) => {
  // The node:test reporter prints "undefined" for a failing before-hook, which hides
  // the actual migration error. Re-throw with the file name and Postgres code attached.
  throw new Error(`applying ${path.basename(f)} failed: ${err.message} [${err.code}]`)
})

test.before(async () => {
  const dataDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'testhub-pg-')), 'data')
  pgServer = new EmbeddedPostgres({
    databaseDir: dataDir,
    port: basePort,
    user: 'postgres',
    password: 'postgres',
    authMethod: 'trust',
    persistent: false,
    onLog: () => {},
    onError: (e) => { /* surfaced via query failures */ },
  })
  await pgServer.initialise()
  await pgServer.start()
  adminPool = new pg.Pool({ host: '127.0.0.1', port: basePort, database: 'postgres', user: 'postgres' })
  await adminPool.query('create database testhub_test')
  await adminPool.end()
  adminPool = new pg.Pool({ host: '127.0.0.1', port: basePort, database: 'testhub_test', user: 'postgres' })
  await sql(path.join(shDir, 'shim.sql'))
  await sql(path.join(migDir, '0001_core.sql'))
  await sql(path.join(migDir, '0002_rls.sql'))
  await sql(path.join(migDir, '0003_security_hardening.sql'))
  await sql(path.join(migDir, '0004_profiles_and_rpcs.sql'))
  await sql(path.join(migDir, '0005_licence_registry_and_fingerprints.sql'))
  await sql(path.join(migDir, '0006_analytics_and_recommendations.sql'))
  await sql(path.join(migDir, '0007_audit_trails_and_hardening.sql'))
  await sql(path.join(migDir, '0008_analytics_recommendations_mistakes.sql'))
  await sql(path.join(shDir, 'grants.sql'))
  // Synthetic fixtures (never real extracted data).
  await adminPool.query(`
    insert into auth.users(id) values ('${STUDENT_A}'), ('${STUDENT_B}'), ('${REVIEWER}');
    insert into public.reviewers(user_id, granted_by) values ('${REVIEWER}', '${REVIEWER}');
    insert into public.sources(source_id, file_name, year, stream, pages, licence_status, origin) values
      ('src_cleared', 'synthetic_paper_2025.pdf', 2025, 'PCM', 30, 'cleared', 'synthetic'),
      ('src_unverified', 'synthetic_paper_2024.pdf', 2024, 'PCM', 30, 'unverified', 'synthetic');
    insert into public.questions(question_id, source_id, question_number, subject, question_text, raw_text, options,
      answer, question_type, quality, licence_status, review_status, bank_status, topic_slug, difficulty, marks,
      answer_verified, answer_source, answer_verified_at, answer_verified_by) values
      ('q_promoted', 'src_cleared', 1, 'Physics',
       'A synthetic promoted question with sufficient length to pass the forty character gate easily.', 'raw text A',
       '["1 m/s","2 m/s","3 m/s","4 m/s"]'::jsonb, 'B', 'mcq_single', 'parsed', 'cleared', 'approved', 'in_bank',
       'kinematics', 2, 2, true, 'synthetic official key 2025', now(), '${REVIEWER}'),
      ('q_staged', 'src_cleared', 2, 'Physics',
       'A synthetic staged question with sufficient length to pass the forty character gate easily.', 'raw text B',
       '["1 m/s","2 m/s","3 m/s","4 m/s"]'::jsonb, null, 'mcq_single', 'needs_review', 'unverified', 'needs_review', 'staged',
       null, null, 1, false, null, null, null);
    -- Legacy row from before the promotion gate existed: approved, in_bank, verified key, but SOURCE licence unverified.
    -- The SELECT policy must hide it even though it exists in the bank.
    set session_replication_role = 'replica';
    insert into public.questions(question_id, source_id, question_number, subject, question_text, raw_text, options,
      answer, question_type, quality, licence_status, review_status, bank_status, topic_slug, difficulty, marks,
      answer_verified, answer_source, answer_verified_at, answer_verified_by) values
      ('q_cleared_source_unverified_key', 'src_unverified', 3, 'Chemistry',
       'A synthetic cleared-source question long enough to pass the forty character gate easily here.', 'raw text C',
       '["opt A","opt B","opt C","opt D"]'::jsonb, 'A', 'mcq_single', 'parsed', 'cleared', 'approved', 'in_bank',
       'physical', 3, 1, true, 'synthetic official key 2025', now(), '${REVIEWER}');
    set session_replication_role = 'origin';

    -- Seed a submitted attempt for STUDENT_A so the dashboard test is order-independent.
    -- The dashboard RPC counts attempts; this guarantees at least one exists for A.
    insert into public.attempts(attempt_id, user_id, test_id, mode, question_ids, started_at, time_limit_seconds)
    values ('a0000000-0000-0000-0000-000000000001'::uuid, '${STUDENT_A}', 'test_seed', 'chapter', '["q_promoted"]'::jsonb, now() - interval '1 hour', 600);
    update public.attempts
    set submitted_at = now() - interval '30 minutes',
        status = 'submitted',
        score = 2,
        max_score = 2
    where attempt_id = 'a0000000-0000-0000-0000-000000000001'::uuid;

    -- Analytics fixtures: one live recommendation + one expired for A, one for B; one mistake for A.
    insert into public.recommendations(user_id, rec_type, topic_slug, subject, difficulty, reason, priority, sample_size, confidence)
    values ('${STUDENT_A}', 'practice', 'kinematics', 'Physics', 2, 'Synthetic: low accuracy on kinematics', 8, 12, 'medium'),
           ('${STUDENT_A}', 'revision', 'physical', 'Chemistry', 3, 'Synthetic: expired recommendation', 9, 5, 'low'),
           ('${STUDENT_B}', 'practice', 'kinematics', 'Physics', 1, 'Synthetic: recommendation for B only', 7, 3, 'low');
    update public.recommendations set expires_at = now() - interval '1 day' where reason = 'Synthetic: expired recommendation';
    insert into public.mistake_notebook(user_id, question_id, attempt_id, student_response, correct_answer, time_spent_seconds, reviewed)
    values ('${STUDENT_A}', 'q_promoted', 'a0000000-0000-0000-0000-000000000001'::uuid, 'A', 'B', 42, false);

    -- Weak-topic history for A: 6 questions, 0.5 accuracy on kinematics -> weak (drives use_weak_topics).
    insert into public.topic_mastery(user_id, topic_slug, subject, total_questions, correct_questions, incorrect_questions, accuracy, mastery_score)
    values ('${STUDENT_A}', 'kinematics', 'Physics', 6, 3, 3, 0.5, 0.4);
  `)
})

test.after(async () => {
  if (adminPool) await adminPool.end()
  if (pgServer) await pgServer.stop()
})

// ---------- 1. Direct table access ----------
test('anon cannot select questions at all', async () => {
  await as(null, 'anon', async (c) => {
    await assert.rejects(() => c.query('select question_id from public.questions'), /permission denied/)
  })
})

test('student cannot select answer, raw_text or unverified columns (column grant)', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    await assert.rejects(() => c.query('select answer from public.questions'), /permission denied/)
    await assert.rejects(() => c.query('select raw_text from public.questions'), /permission denied/)
    await assert.rejects(() => c.query('select answer_verified from public.questions'), /permission denied/)
    await assert.rejects(() => c.query('select licence_status from public.questions'), /permission denied/)
  })
})

test('student sees only promoted gated question, not staged one', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query('select question_id from public.questions order by question_id')
    assert.deepEqual(r.rows.map(x => x.question_id), ['q_cleared_source_unverified_key'].filter(() => false).concat(['q_promoted']).sort())
    // q_cleared_source_unverified_key has unverified SOURCE licence -> hidden
    assert.deepEqual(r.rows.map(x => x.question_id), ['q_promoted'])
  })
})

test('student cannot read sources (reviewer-only)', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query('select count(*)::int as n from public.sources')
    assert.equal(r.rows[0].n, 0) // RLS hides rows; grant exists but policy denies
  })
})

test('student cannot write questions or attempts directly', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    await assert.rejects(() => c.query("update public.questions set answer = 'A' where question_id = 'q_promoted'"), /permission denied/)
    await assert.rejects(() => c.query("insert into public.attempts(user_id, test_id, mode, question_ids, time_limit_seconds) values ($1, 't', 'chapter', '[]', 600)", [STUDENT_A]), /permission denied/)
  })
})

test('student cannot self-grant reviewer role or write role tables', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    await assert.rejects(() => c.query("insert into public.reviewers(user_id) values ($1)", [STUDENT_A]), /permission denied/)
  })
})

// ---------- 2. Attempts: start / submit / cross-user ----------
test('start_attempt for anonymous rejected; student gets only gated question ids', async () => {
  await as(null, 'anon', async (c) => {
    await assert.rejects(() => c.query("select public.start_attempt('chapter', 'Physics', 5)"))
  })
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query("select public.start_attempt('chapter', 'Physics', 5) as out")
    const out = r.rows[0].out
    assert.equal(out.graded, undefined) // start payload has no grades
    // 5 requested but only 1 gated question exists -> 1 id, no marks/answer leakage
    assert.equal(out.question_ids.length, 1)
    assert.deepEqual(out.question_ids, ['q_promoted'])
    assert.equal(out.time_limit_seconds, 3600)
    assert.equal(JSON.stringify(out).includes('answer'), false)
  })
})

test('student cannot start attempt when bank empty for subject', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    await assert.rejects(() => c.query("select public.start_attempt('chapter', 'Biology', 5)"), /no verified questions available/)
  })
})

test('submit_attempt cross-user denied; own attempt scores from verified key', async () => {
  // Student A starts an attempt
  const started = await as(STUDENT_A, 'authenticated', async (c) => (await c.query("select public.start_attempt('chapter', 'Physics', 1) as out")).rows[0].out)
  const attemptId = started.attempt_id
  // Student B cannot submit A's attempt
  await as(STUDENT_B, 'authenticated', async (c) => {
    await assert.rejects(() => c.query("select public.submit_attempt($1, '{}'::jsonb)", [attemptId]), /not your attempt/)
  })
  // Student A submits answers; B (the only key) -> score 2
  await as(STUDENT_A, 'authenticated', async (c) => {
    const out = (await c.query("select public.submit_attempt($1, $2::jsonb) as out", [attemptId, JSON.stringify({ q_promoted: 'B' })])).rows[0].out
    assert.equal(out.graded, true)
    assert.equal(out.score, 2)
    assert.equal(out.max_score, 2)
  })
  // A cannot re-submit
  await as(STUDENT_A, 'authenticated', async (c) => {
    await assert.rejects(() => c.query("select public.submit_attempt($1, '{}'::jsonb)", [attemptId]), /already submitted/)
  })
  // A's own row shows score; B sees nothing of it
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query('select score, max_score, status from public.attempts where attempt_id = $1', [attemptId])
    assert.equal(Number(r.rows[0].score), 2)
  })
  await as(STUDENT_B, 'authenticated', async (c) => {
    const r = await c.query('select count(*)::int n from public.attempts where attempt_id = $1', [attemptId])
    assert.equal(r.rows[0].n, 0)
    const r2 = await c.query('select count(*)::int n from public.attempt_answers where attempt_id = $1', [attemptId])
    assert.equal(r2.rows[0].n, 0)
  })
})

test('submit_attempt rejects question ids outside the attempt', async () => {
  const started = await as(STUDENT_A, 'authenticated', async (c) => (await c.query("select public.start_attempt('chapter', 'Physics', 1) as out")).rows[0].out)
  await as(STUDENT_A, 'authenticated', async (c) => {
    // q_staged is not in the attempt; joining must reject it
    await assert.rejects(() => c.query("select public.submit_attempt($1, $2::jsonb)", [started.attempt_id, JSON.stringify({ q_staged: 'A' })]), /outside this attempt/)
  })
})

// ---------- 3. Promotion gate & reviewer RPCs ----------
test('promotion gate blocks in_bank without verified key; unverified staged question cannot promote', async () => {
  await adminPool.query("update public.questions set review_status = 'approved', licence_status = 'cleared', topic_slug = 'x', difficulty = 3, options = '[\"a\",\"b\",\"c\",\"d\"]'::jsonb where question_id = 'q_staged'")
  await assert.rejects(
    () => adminPool.query("update public.questions set bank_status = 'in_bank' where question_id = 'q_staged'"),
    /verified answer key required/
  )
})

test('review_promote requires approved + key; reviewer can verify key then promote', async () => {
  // staged question: approve without key must still fail at promote
  await as(REVIEWER, 'authenticated', async (c) => {
    await c.query("select public.review_set_status('q_staged', 'approve')")
    await c.query("select public.review_set_question_licence('q_staged', 'cleared')")
    await assert.rejects(() => c.query("select public.review_promote('q_staged')"), /verified answer key required/)
    await c.query("select public.review_set_key('q_staged', 'A', 'synthetic official key 2025')")
    await c.query("select public.review_promote('q_staged')")
  })
  // promoted now visible to students with safe columns only
  await as(STUDENT_B, 'authenticated', async (c) => {
    const r = await c.query("select question_id from public.questions where question_id = 'q_staged'")
    assert.equal(r.rows.length, 1)
  })
})

test('non-reviewer cannot call review RPCs', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    await assert.rejects(() => c.query("select public.review_queue(null, 'needs_review', 20, 0)"), /not authorized/)
    await assert.rejects(() => c.query("select public.review_promote('q_promoted')"), /not authorized/)
    await assert.rejects(() => c.query("select public.review_audit(null, 10)"), /not authorized/)
  })
})

test('reviewer raw_text update impossible; audit rows written', async () => {
  await as(REVIEWER, 'authenticated', async (c) => {
    // Reviewers have NO direct UPDATE grant on questions; all edits flow through the audited RPCs.
    await assert.rejects(() => c.query("update public.questions set raw_text = 'tampered' where question_id = 'q_promoted'"), /permission denied/)
    // Editing via the RPC writes an audit row
    await c.query("select public.review_update_question('q_staged', 'An edited synthetic staged question with sufficient length to pass the forty character gate easily.', null, null, null, null, null, null)")
    const audit = await c.query("select action, actor from public.question_audit where question_id = 'q_staged' order by id")
    // The admin-side fixture update logs a NULL actor (no JWT); the reviewer RPC must log the reviewer.
    const reviewerEdits = audit.rows.filter(r => r.actor === REVIEWER)
    assert.ok(reviewerEdits.length >= 1, 'expected at least one audit row attributed to the reviewer')
  })
})

test('students cannot read audit log (reviewer-only)', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query('select count(*)::int n from public.question_audit')
    assert.equal(r.rows[0].n, 0)
  })
})

// ---------- 4. Batches ----------
test('join_batch requires valid code; no arbitrary self-insert', async () => {
  await adminPool.query("insert into public.batches(institute_name, batch_name, join_code) values ('Synthetic Institute', 'PCM 2027 A', 'JOIN42')")
  await as(STUDENT_A, 'authenticated', async (c) => {
    // arbitrary insert blocked (no insert policy)
    await assert.rejects(() => c.query("insert into public.batch_members(batch_id, student_id) values ((select batch_id from public.batches limit 1), $1)", [STUDENT_A]), /row-level security|permission denied|42501|policy/i)
    await assert.rejects(() => c.query("select public.join_batch('WRONG1')"), /invalid join code/)
    const out = (await c.query("select public.join_batch('JOIN42') as out")).rows[0].out
    assert.equal(out.joined, true)
  })
  // student A now sees the batch; student B does not
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query('select batch_name from public.batches')
    assert.equal(r.rows.length, 1)
  })
  await as(STUDENT_B, 'authenticated', async (c) => {
    const r = await c.query('select count(*)::int n from public.batches')
    assert.equal(r.rows[0].n, 0)
  })
})

// ---------- 5. Licence gate end-to-end ----------
test('question with cleared question but unverified source stays hidden even after promote attempt', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query("select question_id from public.questions where question_id = 'q_cleared_source_unverified_key'")
    assert.equal(r.rows.length, 0)
  })
})

// ---------- 6. 0004: profiles, consents, RPCs ----------
test('handle_new_user trigger provisions a profile from auth.users metadata', async () => {
  // New user arrives via the trigger path with metadata.
  await adminPool.query(`
    insert into auth.users(id, email, raw_user_meta_data, raw_app_meta_data) values
      ('${STUDENT_C}', 'synthetic-c@example.com',
       '{"name": "Synthetic C", "picture": "https://example.com/a.png"}'::jsonb,
       '{"provider": "email"}'::jsonb);
  `)
  await as(STUDENT_C, 'authenticated', async (c) => {
    const r = await c.query('select display_name, provider from public.profiles where user_id = $1', [STUDENT_C])
    assert.equal(r.rows.length, 1)
    assert.equal(r.rows[0].display_name, 'Synthetic C')
    assert.equal(r.rows[0].provider, 'email')
  })
  // Other users cannot read C's profile (own-row policy).
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query("select count(*)::int n from public.profiles where user_id = $1", [STUDENT_C])
    assert.equal(r.rows[0].n, 0)
  })
  // Students cannot insert their own profile row (no insert policy).
  await as(STUDENT_A, 'authenticated', async (c) => {
    await assert.rejects(() => c.query("insert into public.profiles(user_id) values ($1)", [STUDENT_A]), /row-level security|permission denied/i)
  })
})

test('consents: whitelist + granted-only insert; withdrawal allowed; other students invisible', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    // Allowed purpose + granted status.
    await c.query("insert into public.consents(user_id, purpose, status) values ($1, 'product_updates', 'granted')", [STUDENT_A])
    // Rejected: purpose outside whitelist.
    await assert.rejects(() => c.query("insert into public.consents(user_id, purpose, status) values ($1, 'newsletter_spyware', 'granted')", [STUDENT_A]), /row-level security|policy/i)
    // Rejected: withdrawn rows cannot be created directly (only updated to withdrawn).
    await assert.rejects(() => c.query("insert into public.consents(user_id, purpose, status) values ($1, 'analytics', 'withdrawn')", [STUDENT_A]), /row-level security|policy/i)
  })
  // Withdrawal via update is allowed (status must stay 'withdrawn').
  await as(STUDENT_A, 'authenticated', async (c) => {
    await c.query("update public.consents set status = 'withdrawn', withdrawn_at = now() where user_id = $1 and purpose = 'product_updates'", [STUDENT_A])
    const r = await c.query("select status from public.consents where user_id = $1", [STUDENT_A])
    assert.equal(r.rows.length, 1)
    assert.equal(r.rows[0].status, 'withdrawn')
  })
  // Student B cannot see A's consent row.
  await as(STUDENT_B, 'authenticated', async (c) => {
    const r = await c.query("select count(*)::int n from public.consents where user_id = $1", [STUDENT_A])
    assert.equal(r.rows[0].n, 0)
  })
})

test('bank_stats: honest aggregate shape, works for anon (landing page)', async () => {
  await as(null, 'anon', async (c) => {
    const r = await c.query('select public.bank_stats() as out')
    const out = r.rows[0].out
    assert.equal(typeof out.papers, 'number')
    assert.ok(out.papers >= 2)
    assert.ok(out.questions >= 3)
    assert.equal(typeof out.optionCoverage, 'number')
    assert.ok(Array.isArray(out.bySubject) && out.bySubject.length > 0)
    assert.ok(Array.isArray(out.byYear))
    // By this point in the suite the reviewer has approved + promoted q_staged,
    // so all fixture questions are approved and licence-cleared.
    assert.equal(out.reviewStatus, 'approved')
    assert.equal(out.licenceStatus, 'cleared')
    // No leakage: stats must not carry question text or answers.
    assert.equal(JSON.stringify(out).includes('question_text'), false)
    assert.equal(JSON.stringify(out).includes('"answer"'), false)
  })
})

test('student_dashboard: own attempts only, anonymous rejected', async () => {
  await as(null, 'anon', async (c) => {
    // anon has no EXECUTE grant (revoked in 0004); Postgres denies before the
    // function body can run, so the failure is a privilege error, not an exception.
    await assert.rejects(() => c.query('select public.student_dashboard()'), /permission denied for function student_dashboard/)
  })
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query('select public.student_dashboard() as out')
    const out = r.rows[0].out
    // The seeded attempt (status='submitted') should be counted
    assert.ok(out.total_attempts >= 1)
    assert.ok(out.total_questions >= 1)
    assert.ok(Array.isArray(out.weak_topics))
  })
  await as(STUDENT_B, 'authenticated', async (c) => {
    const r = await c.query('select public.student_dashboard() as out')
    const out = r.rows[0].out
    // B has no attempts
    assert.equal(out.total_attempts, 0)
    assert.ok(Array.isArray(out.weak_topics))
  })
})

test('review_summary: reviewer-only; shape matches UI contract', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    await assert.rejects(() => c.query('select public.review_summary()'), /not authorized/)
  })
  await as(REVIEWER, 'authenticated', async (c) => {
    const r = await c.query('select public.review_summary() as out')
    const out = r.rows[0].out
    for (const k of ['reviewed', 'approved', 'rejected', 'promoted', 'keys_verified', 'audit_entries']) {
      assert.equal(typeof out[k], 'number', `${k} missing from review_summary`)
    }
    assert.ok(out.keys_verified >= 2) // q_promoted + q_staged both verified by suite end
    assert.ok(out.audit_entries >= 1) // reviewer RPC edits wrote audit rows
  })
})

// ---------- 8. Analytics & recommendations (0008) ----------
test('get_analytics_summary: anon rejected; own submitted stats only', async () => {
  await as(null, 'anon', async (c) => {
    await assert.rejects(() => c.query('select public.get_analytics_summary()'), /permission denied/)
  })
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query('select public.get_analytics_summary() as out')
    const out = r.rows[0].out
    assert.ok(out.total_attempts >= 1)
    assert.ok(out.total_questions >= 1)
    assert.ok(Number(out.total_score) >= 2)
    assert.ok(Array.isArray(out.weak_topics))
    assert.ok(Array.isArray(out.recent_attempts) && out.recent_attempts.length >= 1)
    assert.equal(typeof out.mistakes_awaiting_review, 'number')
  })
  await as(STUDENT_B, 'authenticated', async (c) => {
    const out = (await c.query('select public.get_analytics_summary() as out')).rows[0].out
    assert.equal(out.total_attempts, 0)
    assert.equal(out.total_questions, 0)
  })
})

test('get_recommendations: own live rows only; expired and other students excluded', async () => {
  await as(null, 'anon', async (c) => {
    await assert.rejects(() => c.query('select public.get_recommendations()'), /permission denied/)
  })
  await as(STUDENT_A, 'authenticated', async (c) => {
    const r = await c.query('select public.get_recommendations() as out')
    const out = r.rows[0].out
    assert.ok(Array.isArray(out))
    // A has one live (kinematics, priority 8) + one expired (excluded). B's row must not appear.
    assert.equal(out.length, 1)
    assert.equal(out[0].topic_slug, 'kinematics')
    assert.equal(out[0].rec_type, 'practice')
    assert.equal(out[0].reason.includes('Synthetic'), true)
  })
  await as(STUDENT_B, 'authenticated', async (c) => {
    const out = (await c.query('select public.get_recommendations() as out')).rows[0].out
    assert.equal(out.length, 1)
    assert.equal(out[0].difficulty, 1)
  })
})

test('get_mistakes: own rows only; limit/reviewed filter honoured', async () => {
  await as(null, 'anon', async (c) => {
    await assert.rejects(() => c.query('select public.get_mistakes(null, 10)'), /permission denied/)
  })
  await as(STUDENT_A, 'authenticated', async (c) => {
    const out = (await c.query('select public.get_mistakes(null, 10) as out')).rows[0].out
    assert.ok(Array.isArray(out) && out.length >= 1)
    assert.equal(out[0].question_id, 'q_promoted')
    assert.equal(out[0].student_response, 'A')
    // Own mistake rows carry the correct answer for revision.
    assert.equal(out[0].correct_answer, 'B')
    // reviewed=false filter returns the pending row...
    const pending = (await c.query('select public.get_mistakes(false, 10) as out')).rows[0].out
    assert.equal(pending.length, 1)
    // ...reviewed=true returns none yet.
    const done = (await c.query('select public.get_mistakes(true, 10) as out')).rows[0].out
    assert.equal(done.length, 0)
    // Invalid limit rejected.
    await assert.rejects(() => c.query('select public.get_mistakes(null, 0)'), /limit must be between 1 and 200/)
  })
  await as(STUDENT_B, 'authenticated', async (c) => {
    const out = (await c.query('select public.get_mistakes(null, 10) as out')).rows[0].out
    assert.equal(out.length, 0)
  })
})

test('mark_mistake_reviewed: own row only; other student cannot touch it', async () => {
  await as(STUDENT_B, 'authenticated', async (c) => {
    await assert.rejects(
      () => c.query("select public.mark_mistake_reviewed('q_promoted', 'a0000000-0000-0000-0000-000000000001'::uuid, true)"),
      /mistake not found/
    )
  })
  await as(STUDENT_A, 'authenticated', async (c) => {
    const out = (await c.query("select public.mark_mistake_reviewed('q_promoted', 'a0000000-0000-0000-0000-000000000001'::uuid, true) as out")).rows[0].out
    assert.equal(out.ok, true)
    assert.equal(out.reviewed, true)
    // It now shows as reviewed.
    const pending = (await c.query('select public.get_mistakes(false, 10) as out')).rows[0].out
    assert.equal(pending.length, 0)
    // Un-review to keep the fixture state consistent for other tests.
    await c.query("select public.mark_mistake_reviewed('q_promoted', 'a0000000-0000-0000-0000-000000000001'::uuid, false)")
  })
})

test('generate_test: creates a real attempts row with JSONB question_ids; no answer leakage', async () => {
  await as(null, 'anon', async (c) => {
    await assert.rejects(() => c.query("select public.generate_test('chapter', null, null, null, 5, 30, false)"), /permission denied/)
  })
  await as(STUDENT_A, 'authenticated', async (c) => {
    const out = (await c.query("select public.generate_test('chapter', array['Physics'], null, null, 5, 30, false) as out")).rows[0].out
    assert.ok(out.attempt_id)
    assert.equal(out.mode, 'chapter')
    assert.ok(Array.isArray(out.question_ids) && out.question_ids.length >= 1)
    assert.equal(out.question_ids.length, out.question_count)
    assert.equal(out.time_limit_minutes, 30)
    assert.ok(Number(out.max_score) >= 2)
    assert.equal(JSON.stringify(out).includes('answer'), false)
    // The attempt row exists and is in_progress in the attempts table (JSONB round-trip).
    const row = await c.query('select question_ids, mode, status, time_limit_seconds from public.attempts where attempt_id = $1', [out.attempt_id])
    assert.equal(row.rows[0].status, 'in_progress')
    assert.equal(row.rows[0].time_limit_seconds, 30 * 60)
    const ids = row.rows[0].question_ids
    assert.ok(Array.isArray(ids))
    assert.deepEqual(ids.slice().sort(), out.question_ids.slice().sort())
    // Invalid inputs rejected.
    await assert.rejects(() => c.query("select public.generate_test('mock', null, null, null, 5, 30, false)"), /invalid test_type/)
    await assert.rejects(() => c.query("select public.generate_test('chapter', null, null, null, 2, 30, false)"), /question_count must be between 5 and 200/)
  })
})

test('generate_test weak_topics: selects the weak-topic questions only (seeded mastery)', async () => {
  await as(STUDENT_A, 'authenticated', async (c) => {
    const out = (await c.query("select public.generate_test('weak_topics', null, null, null, 5, 20, true) as out")).rows[0].out
    assert.equal(out.mode, 'sectional')
    assert.ok(out.question_ids.length >= 1)
    // Every selected question must be in the kinematics topic (A's seeded weak topic).
    const q = await c.query('select distinct topic_slug from public.questions where question_id = any($1)', [out.question_ids])
    assert.deepEqual(q.rows.map(r => r.topic_slug), ['kinematics'])
  })
})
