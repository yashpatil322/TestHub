// Dependency-free smoke tests for the local dev API and the extracted SQLite bank.
// Run from repo root: `npm test` (or `node --test server/`).
// These tests assert what is TRUE today: real extracted stats, unverified provenance,
// and that grading is refused — they must FAIL if anyone fakes a key or an import.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DB = path.join(root, 'ingest', 'out', 'testhub.db')
const PORT = 8791
const ADMIN_PORT = 8792
const BASE = `http://127.0.0.1:${PORT}`
const ADMIN_BASE = `http://127.0.0.1:${ADMIN_PORT}`
const ADMIN_TOKEN = 'test-admin-token-for-smoke-tests'

// --- SQLite invariants (offline, no server needed) ---
test('extracted bank: counts and provenance flags are honest', () => {
  const d = new DatabaseSync(DB, { readonly: true })
  const questions = d.prepare('select count(*) c from questions').get().c
  const papers = d.prepare('select count(*) c from sources').get().c
  const licences = d.prepare('select distinct licence_status from questions').all().map(r => r.licence_status)
  assert.ok(questions >= 20000, `expected the full extracted bank, got ${questions}`)
  assert.ok(papers >= 140, `expected the parsed papers, got ${papers}`)
  // Answer keys come only from the ExamGOAL Chemistry extractions, must always be flagged
  // unverified / needs_review / staged, and exist ONLY in that one source. No other origin
  // (the official CEC archive has none) may carry an answer, so this pins provenance rather
  // than a blanket zero.
  const answered = d.prepare("select count(*) c from questions where answer is not null and answer != ''").get().c
  const answeredExamgoal = d.prepare("select count(*) c from questions where answer is not null and answer != '' and origin = 'examoal'").get().c
  const answeredVerifiedOrTriaged = d.prepare("select count(*) c from questions where answer is not null and answer != '' and (review_status != 'needs_review' or bank_status != 'staged' or licence_status != 'unverified')").get().c
  assert.equal(answered, answeredExamgoal, 'answer keys exist only on the examoal origin')
  assert.equal(answeredVerifiedOrTriaged, 0, 'answer-carrying rows stay needs_review/staged/unverified')
  assert.deepEqual(licences, ['unverified'])
  d.close()
})

// --- HTTP surface (spawns the dev API on an ephemeral port) ---
let child
const waitForHealth = async () => {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`)
      if (r.ok) return
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('dev API did not start')
}

test.before(async () => {
  child = spawn(process.execPath, [path.join(root, 'server', 'dev-api.mjs')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore'
  })
  await waitForHealth()
})
test.after(() => { child?.kill() })

test('health responds ok', async () => {
  const r = await fetch(`${BASE}/api/health`)
  assert.equal(r.status, 200)
  const body = await r.json()
  assert.equal(body.ok, true)
  assert.ok(['sqlite', 'supabase'].includes(body.mode))
})

test('bank stats are real counts, flagged unverified', async () => {
  const r = await fetch(`${BASE}/api/bank/stats`)
  assert.equal(r.status, 200)
  const s = await r.json()
  // Assert parity with the on-disk bank rather than hardcoded counts: the bank is a local
  // git-ignored artifact (rebuilt by ingest scripts), so its size legitimately drifts.
  const d = new DatabaseSync(DB, { readonly: true })
  const expectPapers = d.prepare('select count(*) c from sources').get().c
  const expectQuestions = d.prepare('select count(*) c from questions').get().c
  d.close()
  assert.equal(s.papers, expectPapers)
  assert.equal(s.questions, expectQuestions)
  assert.equal(s.reviewStatus, 'needs_review')
  assert.equal(s.licenceStatus, 'unverified')
  assert.ok(Array.isArray(s.bySubject) && s.bySubject.length >= 5)
})

test('practice start returns flagged, unverified questions', async () => {
  const r = await fetch(`${BASE}/api/practice/start`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subject: 'Physics', count: 2 })
  })
  assert.equal(r.status, 200)
  const body = await r.json()
  assert.equal(body.review_status, 'needs_review')
  assert.ok(body.note.toLowerCase().includes('unverified'))
  assert.ok(Array.isArray(body.questions))
})

test('practice submit refuses to grade (no verified key)', async () => {
  const r = await fetch(`${BASE}/api/practice/submit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ answers: { Q1: 'A' } })
  })
  assert.equal(r.status, 200)
  const body = await r.json()
  assert.equal(body.graded, false)
  assert.ok(body.reason.toLowerCase().includes('answer key'))
})

// --- Admin review surface (separate server instance with token + isolated overlay) ---
let adminChild
const waitForHealthOn = async (base) => {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/api/health`)
      if (r.ok) return
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('admin dev API did not start')
}

const adminFetch = (p, { method = 'GET', body, auth = true } = {}) =>
  fetch(`${ADMIN_BASE}${p}`, {
    method,
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${ADMIN_TOKEN}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })

test.before(async () => {
  const overlayPath = path.join(os.tmpdir(), `testhub-overlay-${process.pid}.json`)
  adminChild = spawn(process.execPath, [path.join(root, 'server', 'dev-api.mjs')], {
    env: { ...process.env, PORT: String(ADMIN_PORT), TESTHUB_ADMIN_TOKEN: ADMIN_TOKEN, TESTHUB_OVERLAY: overlayPath },
    stdio: 'ignore'
  })
  await waitForHealthOn(ADMIN_BASE)
})
test.after(() => { adminChild?.kill() })

test('admin endpoints fail closed without a token match', async () => {
  const noAuth = await adminFetch('/api/admin/review/list?limit=1', { auth: false })
  assert.equal(noAuth.status, 401)
  const bad = await fetch(`${ADMIN_BASE}/api/admin/review/list?limit=1`, { headers: { authorization: 'Bearer wrong' } })
  assert.equal(bad.status, 401)
})

test('admin review flow: list -> approve -> verify key -> promote -> summary', async () => {
  const list = await adminFetch('/api/admin/review/list?limit=1&status=needs_review')
  assert.equal(list.status, 200)
  const { items } = await list.json()
  assert.ok(Array.isArray(items) && items.length === 1)
  const qid = items[0].question_id

  // promote before approval must be refused by the gate
  const early = await adminFetch('/api/admin/review/status', { method: 'POST', body: { question_id: qid, action: 'promote' } })
  assert.equal(early.status, 409)

  const approve = await adminFetch('/api/admin/review/status', { method: 'POST', body: { question_id: qid, action: 'approve' } })
  assert.equal(approve.status, 200)
  const approved = await approve.json()
  assert.equal(approved.item.review_status, 'approved')

  // promote before verified key must be refused
  const gated = await adminFetch('/api/admin/review/status', { method: 'POST', body: { question_id: qid, action: 'promote' } })
  assert.equal(gated.status, 409)

  const key = await adminFetch('/api/admin/review/verify-key', { method: 'POST', body: { question_id: qid, answer: 'A', source: 'synthetic official key 2025' } })
  assert.equal(key.status, 200)
  assert.equal((await key.json()).item.answer_verified, true)

  const promote = await adminFetch('/api/admin/review/status', { method: 'POST', body: { question_id: qid, action: 'promote' } })
  assert.equal(promote.status, 200)
  assert.equal((await promote.json()).item.bank_status, 'in_bank')

  const summary = await adminFetch('/api/admin/review/summary')
  assert.equal(summary.status, 200)
  const s = await summary.json()
  assert.ok(s.audit_entries >= 3)
  assert.ok(s.keys_verified >= 1)
})


test('unknown route returns 404', async () => {
  const r = await fetch(`${BASE}/api/nope`)
  assert.equal(r.status, 404)
})

test('admin review endpoints reject malformed JSON and non-admin writes to public routes', async () => {
  const h = { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'application/json' }
  const bad = await fetch(`${ADMIN_BASE}/api/admin/review/status`, { method: 'POST', headers: h, body: '{nope' })
  assert.equal(bad.status, 400)
  const wrong = await fetch(`${BASE}/api/practice/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'garbage' })
  assert.equal(wrong.status, 400)
})
