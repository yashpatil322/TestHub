// Minimal local dev API for TestHub (Node built-ins only). Serves real extracted bank data.
// Answers are NOT verified yet, so /api/attempt/submit cannot grade — it reports what would be needed.
// Admin review endpoints (#/admin) are gated by TESTHUB_ADMIN_TOKEN and FAIL CLOSED when it is unset.
import http from 'node:http'
import crypto from 'node:crypto'
import { bankStats, getQuestionsByIds, getDb } from './db.mjs'
import { listReviewItems, setReview, verifyKey, reviewSummary } from './overlay.mjs'

const PORT = process.env.PORT ? Number(process.env.PORT) : 8787
const HOST = process.env.HOST || '127.0.0.1'
const ADMIN_TOKEN = process.env.TESTHUB_ADMIN_TOKEN || ''
const SUBJECTS = new Set(['Physics', 'Chemistry', 'Mathematics', 'Biology', 'Unknown'])
const MAX_BODY = 64 * 1024

const cleanIds = (d, subject, limit) => {
  const rows = d.prepare(
    `select q.question_id, q.subject, q.question_text, q.options from questions q where q.subject = ? and length(question_text) >= 40 and question_text not like '%(A)%'`
  ).all(subject)
  const ok = []
  for (const r of rows) {
    try {
      const o = JSON.parse(r.options)
      if (Array.isArray(o) && o.length === 4 && o.every(x => String(x).trim().length > 0)) ok.push(r.question_id)
    } catch { /* skip */ }
    if (ok.length >= limit * 4) break
  }
  return ok
}

const timingSafeEq = (a, b) => {
  const ab = Buffer.from(String(a))
  const bb = Buffer.from(String(b))
  if (ab.length !== bb.length) return false
  return crypto.timingSafeEqual(ab, bb)
}
const isAdmin = (req) => {
  if (!ADMIN_TOKEN) return false
  const h = String(req.headers['authorization'] || '')
  const m = h.match(/^Bearer (.+)$/)
  return !!m && timingSafeEq(m[1], ADMIN_TOKEN)
}

const send = (res, status, body, req) => {
  // No wildcard CORS: same-origin via the Vite proxy; echo the local Origin only if it is a local dev origin.
  const origin = req?.headers?.origin
  const headers = { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' }
  if (origin && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
    headers['access-control-allow-origin'] = origin
    headers['vary'] = 'origin'
    headers['access-control-allow-headers'] = 'content-type, authorization'
  }
  res.writeHead(status, headers)
  res.end(JSON.stringify(body))
}

const parseJSONBody = (req, cb) => {
  let body = ''
  let tooBig = false
  req.on('data', c => {
    body += c
    if (body.length > MAX_BODY) { tooBig = true; req.destroy() }
  })
  req.on('end', () => {
    if (tooBig) return cb(null, { status: 413, error: 'body_too_large' })
    try {
      const parsed = body.trim() ? JSON.parse(body) : {}
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return cb(null, { status: 400, error: 'expected a JSON object' })
      cb(parsed, null)
    } catch {
      cb(null, { status: 400, error: 'invalid JSON' })
    }
  })
  req.on('error', () => cb(null, { status: 400, error: 'request_error' }))
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`)
  if (req.method === 'OPTIONS') return send(res, 204, {}, req)

  if (url.pathname === '/api/health') return send(res, 200, { ok: true }, req)
  if (url.pathname === '/api/bank/stats') return send(res, 200, bankStats(), req)
  if (url.pathname === '/api/bank/questions') {
    const subject = url.searchParams.get('subject') || null
    if (subject && !SUBJECTS.has(subject)) return send(res, 400, { error: 'unknown subject' }, req)
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 10) || 10, 1), 25)
    const d = getDb()
    const clauses = [], params = []
    if (subject) { clauses.push('q.subject = ?'); params.push(subject) }
    const rows = d.prepare(`select q.question_id, q.question_number, q.subject, q.question_text, q.options, s.year from questions q join sources s on s.source_id = q.source_id ${clauses.length ? 'where ' + clauses.join(' and ') : ''} order by q.rowid limit ?`).all(...params, limit)
    return send(res, 200, { review_status: 'needs_review', licence_status: 'unverified', questions: rows.map(r => ({ ...r, options: r.options ? JSON.parse(r.options) : null })) }, req)
  }
  if (url.pathname === '/api/practice/start' && req.method === 'POST') {
    return parseJSONBody(req, (body, err) => {
      if (err) return send(res, err.status, err, req)
      const subject = typeof body.subject === 'string' && SUBJECTS.has(body.subject) ? body.subject : null
      if (!subject) return send(res, 400, { error: 'subject must be one of Physics, Chemistry, Mathematics, Biology, Unknown' }, req)
      const count = Math.min(Math.max(Number(body.count) || 5, 1), 10)
      const d = getDb()
      const ids = cleanIds(d, subject, count)
      const picked = ids.slice(0, count)
      const questions = getQuestionsByIds(picked).map(q => ({ question_id: q.question_id, subject: q.subject, question_text: q.question_text, options: q.options ? JSON.parse(q.options) : null, year: q.year }))
      send(res, 200, { note: 'Extracted text only; options are raw OCR-like output and are NOT verified. No answer key is present for these papers in the supplied archive.', review_status: 'needs_review', questions }, req)
    })
  }
  if (url.pathname === '/api/practice/submit' && req.method === 'POST') {
    return parseJSONBody(req, (body, err) => {
      if (err) return send(res, err.status, err, req)
      const answers = body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers) ? body.answers : {}
      send(res, 200, { graded: false, reason: 'No verified answer key exists for the supplied MHT-CET papers. Nothing was stored or scored.', received: Object.keys(answers).length }, req)
    })
  }

  // ---------- Admin review queue (token-gated, fail-closed) ----------
  if (url.pathname.startsWith('/api/admin/')) {
    if (!ADMIN_TOKEN) return send(res, 503, { error: 'admin_not_configured', reason: 'TESTHUB_ADMIN_TOKEN is not set; admin API is disabled' }, req)
    if (!isAdmin(req)) return send(res, 401, { error: 'unauthorized' }, req)

    if (url.pathname === '/api/admin/review/summary' && req.method === 'GET') {
      return send(res, 200, reviewSummary(), req)
    }
    if (url.pathname === '/api/admin/review/list' && req.method === 'GET') {
      const status = url.searchParams.get('status') || null
      const subject = url.searchParams.get('subject') || null
      if (subject && !SUBJECTS.has(subject)) return send(res, 400, { error: 'unknown subject' }, req)
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 25) || 25, 1), 100)
      const offset = Math.max(Number(url.searchParams.get('offset') || 0) || 0, 0)
      return send(res, 200, listReviewItems({ status, subject, limit, offset }), req)
    }
    if (url.pathname === '/api/admin/review/status' && req.method === 'POST') {
      return parseJSONBody(req, (body, err) => {
        if (err) return send(res, err.status, err, req)
        const { question_id, action, note } = body
        if (typeof question_id !== 'string' || !question_id.trim()) return send(res, 400, { error: 'question_id required' }, req)
        try {
          const item = setReview({ question_id: question_id.trim(), action, note: typeof note === 'string' ? note : null })
          send(res, 200, { ok: true, item }, req)
        } catch (e) {
          send(res, e.code === 'gate' ? 409 : 400, { error: String(e.message || e) }, req)
        }
      })
    }
    if (url.pathname === '/api/admin/review/verify-key' && req.method === 'POST') {
      return parseJSONBody(req, (body, err) => {
        if (err) return send(res, err.status, err, req)
        const { question_id, answer, source } = body
        if (typeof question_id !== 'string' || !question_id.trim()) return send(res, 400, { error: 'question_id required' }, req)
        try {
          const item = verifyKey({ question_id: question_id.trim(), answer, key_source: typeof source === 'string' ? source : null })
          send(res, 200, { ok: true, item }, req)
        } catch (e) {
          send(res, 400, { error: String(e.message || e) }, req)
        }
      })
    }
  }

  send(res, 404, { error: 'not_found' }, req)
})
server.listen(PORT, HOST, () => console.log(`TestHub dev API on http://${HOST}:${PORT}`))
