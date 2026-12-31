// Local RLS/migration tests on a real embedded Postgres (real binaries, local port, trust auth).
// Applies shim -> 0001 -> 0002 -> 0003 -> grants, seeds synthetic fixtures, then exercises the
// policy + RPC surface as anon, student A, student B, reviewer and admin.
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

const sql = (f) => adminPool.query(readSql(f))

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
