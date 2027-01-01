// Diagnostic: runs the rls.test.mjs before-hook setup step-by-step and prints the exact
// SQL exception that kills the suite (the node:test reporter shows "undefined" otherwise).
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

const readSql = (f) => fs.readFileSync(f, 'utf8')
let basePort = 55990 + (process.pid % 1000)

const boot = async () => {
  const dataDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'testhub-pgdiag-')), 'data')
  const pgServer = new EmbeddedPostgres({
    databaseDir: dataDir,
    port: basePort,
    user: 'postgres',
    password: 'postgres',
    authMethod: 'trust',
    persistent: false,
    onLog: () => {},
    onError: () => {},
  })
  await pgServer.initialise()
  await pgServer.start()
  return pgServer
}

const dump = (label, err) => {
  console.error(`${label}: ${typeof err} ${String(err)}`)
  if (err && typeof err === 'object') {
    for (const k of ['message', 'code', 'detail', 'hint', 'position', 'stack']) {
      if (err[k] !== undefined) console.error(`  ${k}: ${String(err[k]).slice(0, 500)}`)
    }
  }
}
process.on('uncaughtException', (err) => { dump('UNCAUGHT', err); process.exit(1) })
process.on('unhandledRejection', (reason) => { dump('UNHANDLED REJECTION', reason); process.exit(1) })

const step = async (label, fn) => {
  try {
    await fn()
    console.log(`ok    ${label}`)
    return true
  } catch (err) {
    console.log(`FAIL  ${label}`)
    console.log(`      message : ${err.message}`)
    console.log(`      code    : ${err.code}`)
    console.log(`      detail  : ${err.detail ?? '-'}`)
    console.log(`      hint    : ${err.hint ?? '-'}`)
    console.log(`      position: ${err.position ?? '-'}`)
    console.log(`      schema  : ${err.schema ?? '-'}`)
    console.log(`      table   : ${err.table ?? '-'}`)
    if (err.sql) console.log(`      sql     : ${String(err.sql).slice(0, 200)}`)
    if (err.stack) console.log(err.stack.split('\n').slice(1, 4).join('\n'))
    return false
  }
}

const pgServer = await boot()
let adminPool = new pg.Pool({ host: '127.0.0.1', port: basePort, database: 'postgres', user: 'postgres' })

if (!(await step('create database testhub_test', () => adminPool.query('create database testhub_test')))) {
  await adminPool.end(); await pgServer.stop(); process.exit(1)
}
await adminPool.end()
adminPool = new pg.Pool({ host: '127.0.0.1', port: basePort, database: 'testhub_test', user: 'postgres' })

const files = [
  path.join(shDir, 'shim.sql'),
  path.join(migDir, '0001_core.sql'),
  path.join(migDir, '0002_rls.sql'),
  path.join(migDir, '0003_security_hardening.sql'),
  path.join(migDir, '0004_profiles_and_rpcs.sql'),
  path.join(migDir, '0005_licence_registry_and_fingerprints.sql'),
  path.join(migDir, '0006_analytics_and_recommendations.sql'),
  path.join(migDir, '0007_audit_trails_and_hardening.sql'),
  path.join(shDir, 'grants.sql'),
]
let allOk = true
for (const f of files) {
  const ok = await step(`apply ${path.basename(f)}`, () => adminPool.query(readSql(f)))
  if (!ok) { allOk = false; break }
}

// The exact fixture block from rls.test.mjs (single multi-statement query).
const fixtureSql = `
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
    set session_replication_role = 'replica';
    insert into public.questions(question_id, source_id, question_number, subject, question_text, raw_text, options,
      answer, question_type, quality, licence_status, review_status, bank_status, topic_slug, difficulty, marks,
      answer_verified, answer_source, answer_verified_at, answer_verified_by) values
      ('q_cleared_source_unverified_key', 'src_unverified', 3, 'Chemistry',
       'A synthetic cleared-source question long enough to pass the forty character gate easily here.', 'raw text C',
       '["opt A","opt B","opt C","opt D"]'::jsonb, 'A', 'mcq_single', 'parsed', 'cleared', 'approved', 'in_bank',
       'physical', 3, 1, true, 'synthetic official key 2025', now(), '${REVIEWER}');
    set session_replication_role = 'origin';

    insert into public.attempts(attempt_id, user_id, test_id, mode, question_ids, started_at, time_limit_seconds)
    values ('a0000000-0000-0000-0000-000000000001'::uuid, '${STUDENT_A}', 'test_seed', 'chapter', '["q_promoted"]'::jsonb, now() - interval '1 hour', 600);
    update public.attempts
    set submitted_at = now() - interval '30 minutes',
        status = 'submitted',
        score = 2,
        max_score = 2
    where attempt_id = 'a0000000-0000-0000-0000-000000000001'::uuid;
  `
if (allOk) {
  await step('seed fixtures (exact rls.test.mjs block)', () => adminPool.query(fixtureSql))
}

await adminPool.end()
await pgServer.stop()
process.exit(allOk ? 0 : 1)