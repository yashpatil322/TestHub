// Shared API request handler for TestHub. Used by BOTH server/dev-api.mjs (local
// node http server) and api/[...slug].js (Vercel serverless, hosted staging) so the
// two behave identically.
//
// Data modes (priority order):
//   1. SUPABASE_URL + SUPABASE_ANON_KEY set  -> Supabase mode. Reads/writes go through
//      a per-request user-context client (auth.uid() enforced by Postgres RLS).
//      The anon key only ever reaches the DB with a user JWT, or calls security-definer
//      RPCs. There is no service-role bypass anywhere in this file.
//   2. Otherwise (local SQLite dev)          -> existing dev behavior: extracted SQLite
//      bank + file overlay for admin review decisions, gated by TESTHUB_ADMIN_TOKEN.
//
// In hosted staging (VERCEL=1 or TESTHUB_HOSTED=1) the local admin-token path is
// REFUSED so a stray token can never act as an auth mechanism.
import { createClient } from '@supabase/supabase-js'
import { bankStats, getQuestionsByIds, getDb } from './db.mjs'
import { listReviewItems, setReview, verifyKey, reviewSummary } from './overlay.mjs'

const SUBJECTS = new Set(['Physics', 'Chemistry', 'Mathematics', 'Biology', 'Unknown'])
const MAX_BODY = 64 * 1024
const REVIEW_STATUSES = new Set(['needs_review', 'in_review', 'approved', 'rejected'])

const isHosted = (env) => Boolean(env.VERCEL) || env.TESTHUB_HOSTED === '1'
const supabaseConfigured = (env) => Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY)
const bearerToken = (headers) => {
  const m = String(headers?.authorization || headers?.Authorization || '').match(/^Bearer (.+)$/)
  return m ? m[1] : null
}
const localOrigin = (o) => typeof o === 'string' && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(o)

const json = (status, body, headers = {}) => ({ status, body, headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...headers } })
const corsFor = (reqHeaders, env) => {
  const origin = reqHeaders?.origin
  if (!isHosted(env) && origin && localOrigin(origin)) {
    return { 'access-control-allow-origin': origin, vary: 'origin', 'access-control-allow-headers': 'content-type, authorization' }
  }
  return {}
}

// Per-request Supabase client bound to the end user's JWT. PostgREST sets
// request.jwt.claims so auth.uid() and is_reviewer() see the caller, and RLS applies.
const userClient = (env, token) =>
  createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })

const callerFor = async (env, headers) => {
  const token = bearerToken(headers)
  if (!token) return { error: json(401, { error: 'sign_in_required' }, corsFor(headers, env)) }
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data?.user) return { error: json(401, { error: 'invalid_or_expired_session' }, corsFor(headers, env)) }
  return { user: data.user, client: userClient(env, token) }
}

const rpcError = (e) => String(e?.message || e || 'request_failed')
const statusFor = (e) => /not authorized/i.test(rpcError(e)) ? 403 : 400

const parseBody = (body) => {
  if (body == null) return { value: {} }
  if (typeof body === 'object') return { value: body }
  const raw = String(body)
  if (raw.length > MAX_BODY) return { error: { status: 413, body: { error: 'body_too_large' } } }
  if (!raw.trim()) return { value: {} }
  try {
    const parsed = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { error: { status: 400, body: { error: 'expected a JSON object' } } }
    return { value: parsed }
  } catch {
    return { error: { status: 400, body: { error: 'invalid JSON' } } }
  }
}

export function createHandler({ env = process.env } = {}) {
  const useSupabase = supabaseConfigured(env)
  const hosted = isHosted(env)

  return async function handle({ method, pathname, query = {}, headers = {}, body }) {
    const cors = corsFor(headers, env)
    const done = (status, payload) => json(status, payload, cors)

    if (method === 'OPTIONS') return { status: 204, body: null, headers: { ...cors, 'content-type': 'application/json; charset=utf-8' } }

    // ---------- Public-ish surface ----------
    if (pathname === '/api/health') {
      return done(200, { ok: true, mode: useSupabase ? 'supabase' : 'sqlite', hosted })
    }

    if (pathname === '/api/bank/stats' && method === 'GET') {
      if (!useSupabase) return done(200, bankStats())
      // Public landing-page stat: aggregate counts only, and bank_stats() is granted to
      // anon in 0004 — so no user sign-in is required. Anon client only; no service role.
      const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
      const { data, error } = await anon.rpc('bank_stats')
      if (error) return done(500, { error: rpcError(error) })
      return done(200, data)
    }

    if (pathname === '/api/bank/questions' && method === 'GET') {
      const subject = query.subject || null
      if (subject && !SUBJECTS.has(subject)) return done(400, { error: 'unknown subject' })
      const limit = Math.min(Math.max(Number(query.limit || 10) || 10, 1), 25)
      if (!useSupabase) {
        const d = getDb()
        const clauses = [], params = []
        if (subject) { clauses.push('q.subject = ?'); params.push(subject) }
        const rows = d.prepare(`select q.question_id, q.question_number, q.subject, q.question_text, q.options, s.year from questions q join sources s on s.source_id = q.source_id ${clauses.length ? 'where ' + clauses.join(' and ') : ''} order by q.rowid limit ?`).all(...params, limit)
        return done(200, { review_status: 'needs_review', licence_status: 'unverified', rows })
      }
      const who = await callerFor(env, headers)
      if (who.error) return who.error
      let q = who.client.from('questions').select('question_id, question_number, subject, question_text, options, marks, question_type, topic_slug, difficulty').eq('bank_status', 'in_bank').order('question_id').limit(limit)
      if (subject) q = q.eq('subject', subject)
      const { data, error } = await q
      if (error) return done(500, { error: rpcError(error) })
      return done(200, { review_status: 'approved', licence_status: 'cleared', rows: data || [] })
    }

    if (pathname === '/api/practice/start' && method === 'POST') {
      const parsed = parseBody(body)
      if (parsed.error) return { ...json(parsed.error.status, parsed.error.body), headers: { ...json(parsed.error.status, parsed.error.body).headers, ...cors } }
      const { subject, count } = parsed.value
      if (typeof subject !== 'string' || !SUBJECTS.has(subject)) return done(400, { error: 'unknown subject' })
      const n = Number(count)
      if (!Number.isInteger(n) || n < 1 || n > 10) return done(400, { error: 'count must be 1-10' })

      if (!useSupabase) {
        // SQLite dev mode: local verified/staged rows only, ungraded, by design.
        const d = getDb()
        const rows = d.prepare(`select q.question_id, q.subject, q.question_text, q.options, s.year from questions q join sources s on s.source_id = q.source_id where q.subject = ? and length(question_text) >= 40 and q.options is not null and q.options != 'null' order by random() limit ?`).all(subject, n * 3)
        const picked = []
        for (const r of rows) {
          try {
            const o = JSON.parse(r.options)
            if (Array.isArray(o) && o.length === 4 && o.every(x => String(x).trim().length > 0)) picked.push({ ...r, options: o })
          } catch { /* skip malformed options */ }
          if (picked.length >= n) break
        }
        return done(200, {
          questions: picked,
          note: 'Local dev bank: questions are unverified and licence-cleared for nothing. Practice is ungraded in this mode.',
          review_status: 'needs_review',
          attempt_id: null,
          ungraded: true,
        })
      }

      const who = await callerFor(env, headers)
      if (who.error) return who.error
      const { data: start, error: startErr } = await who.client.rpc('start_attempt', { p_mode: 'chapter', p_subject: subject, p_count: n })
      if (startErr) {
        const msg = rpcError(startErr)
        return done(/no verified questions available/i.test(msg) ? 409 : statusFor(startErr), { error: msg })
      }
      const ids = Array.isArray(start?.question_ids) ? start.question_ids : JSON.parse(start?.question_ids || '[]')
      if (!ids.length) return done(409, { error: 'no verified questions available' })
      const { data: rows, error: qErr } = await who.client
        .from('questions')
        .select('question_id, subject, question_text, options, marks, question_type, topic_slug, difficulty')
        .in('question_id', ids)
      if (qErr) return done(500, { error: rpcError(qErr) })
      const order = new Map(ids.map((id, i) => [id, i]))
      const questions = (rows || []).slice().sort((a, b) => (order.get(a.question_id) ?? 0) - (order.get(b.question_id) ?? 0))
        .map(({ question_id, subject: s, question_text, options }) => ({ question_id, subject: s, question_text, options, year: null }))
      return done(200, {
        questions,
        note: 'Served from the verified, licence-cleared bank. Your attempt is recorded and scored server-side.',
        review_status: 'approved',
        attempt_id: start.attempt_id,
        time_limit_seconds: start.time_limit_seconds,
        ungraded: false,
      })
    }

    if (pathname === '/api/practice/submit' && method === 'POST') {
      const parsed = parseBody(body)
      if (parsed.error) return json(parsed.error.status, parsed.error.body, cors)
      const { answers, attempt_id } = parsed.value
      if (answers === null || typeof answers !== 'object' || Array.isArray(answers)) return done(400, { error: 'answers must be a JSON object' })
      const received = Object.keys(answers).length

      if (!useSupabase) {
        return done(200, { graded: false, reason: 'Answer keys are not verified yet, so this practice set cannot be graded. Your responses were received but not scored.', received })
      }
      if (typeof attempt_id !== 'string' || !attempt_id.trim()) return done(400, { error: 'attempt_id required — start the test again' })
      const who = await callerFor(env, headers)
      if (who.error) return who.error
      const { data, error } = await who.client.rpc('submit_attempt', { p_attempt_id: attempt_id.trim(), p_answers: answers })
      if (error) return done(statusFor(error), { error: rpcError(error) })
      if (data?.graded) return done(200, { graded: true, score: Number(data.score), max_score: Number(data.max_score), received })
      return done(200, { graded: false, reason: data?.reason || 'This attempt could not be graded.', max_score: data?.max_score != null ? Number(data.max_score) : undefined, received })
    }

    // ---------- Admin / reviewer surface ----------
    if (pathname.startsWith('/api/admin/')) {
      if (useSupabase || hosted) {
        // Hosted staging and Supabase mode: reviewer-only via Supabase Auth + is_reviewer().
        // The local TESTHUB_ADMIN_TOKEN is never honored here.
        if (!useSupabase) return done(503, { error: 'hosted_staging_requires_supabase' })
        const who = await callerFor(env, headers)
        if (who.error) return who.error
        const c = who.client

        if (pathname === '/api/admin/review/list' && method === 'GET') {
          const status = query.status || 'needs_review'
          if (!REVIEW_STATUSES.has(status)) return done(400, { error: 'unknown review status' })
          const subject = query.subject || null
          if (subject && !SUBJECTS.has(subject)) return done(400, { error: 'unknown subject' })
          const limit = Math.min(Math.max(Number(query.limit || 20) || 20, 1), 50)
          const offset = Math.max(Number(query.offset || 0) || 0, 0)
          const { data, error } = await c.rpc('review_queue', { p_subject: subject, p_status: status, p_limit: limit, p_offset: offset })
          if (error) return done(statusFor(error), { error: rpcError(error) })
          const items = (data || []).map((r) => ({
            question_id: r.question_id,
            question_number: r.question_number,
            subject: r.subject,
            question_text: r.question_text,
            options: Array.isArray(r.options) ? r.options : null,
            year: r.year ?? null,
            stream: r.stream ?? null,
            source_licence_status: r.source_licence,
            review_status: r.review_status,
            bank_status: r.bank_status,
            answer: r.answer,
            answer_verified: r.answer_verified,
            answer_source: r.answer_source,
            reviewed_at: null,
            reviewed_by: null,
          }))
          return done(200, { total: items.length, items })
        }
        if (pathname === '/api/admin/review/summary' && method === 'GET') {
          const { data, error } = await c.rpc('review_summary')
          if (error) return done(statusFor(error), { error: rpcError(error) })
          return done(200, data)
        }
        if (pathname === '/api/admin/review/status' && method === 'POST') {
          const parsed = parseBody(body)
          if (parsed.error) return json(parsed.error.status, parsed.error.body, cors)
          const { question_id, action } = parsed.value
          if (typeof question_id !== 'string' || !question_id.trim()) return done(400, { error: 'question_id required' })
          if (!['approve', 'reject', 'reset', 'submit', 'promote'].includes(action)) return done(400, { error: 'action must be approve|reject|reset|submit|promote' })
          const rpc = action === 'promote' ? 'review_promote' : 'review_set_status'
          const args = action === 'promote' ? { p_question_id: question_id.trim() } : { p_question_id: question_id.trim(), p_action: action }
          const { data, error } = await c.rpc(rpc, args)
          if (error) return done(statusFor(error), { error: rpcError(error) })
          return done(200, { ok: true, result: data })
        }
        if (pathname === '/api/admin/review/verify-key' && method === 'POST') {
          const parsed = parseBody(body)
          if (parsed.error) return json(parsed.error.status, parsed.error.body, cors)
          const { question_id, answer, source } = parsed.value
          if (typeof question_id !== 'string' || !question_id.trim()) return done(400, { error: 'question_id required' })
          if (!['A', 'B', 'C', 'D'].includes(answer)) return done(400, { error: 'answer must be one of A, B, C, D' })
          const { data, error } = await c.rpc('review_set_key', { p_question_id: question_id.trim(), p_answer: answer, p_answer_source: typeof source === 'string' ? source : '' })
          if (error) return done(statusFor(error), { error: rpcError(error) })
          return done(200, { ok: true, result: data })
        }
        return done(404, { error: 'not_found' })
      }

      // Local SQLite dev mode only: timing-safe admin token, fail-closed when unset.
      const token = bearerToken(headers)
      if (!env.TESTHUB_ADMIN_TOKEN) return done(503, { error: 'admin_api_not_configured' })
      if (!token) return done(401, { error: 'sign_in_required' })
      const { timingSafeEqual } = await import('node:crypto')
      const a = Buffer.from(token), b = Buffer.from(env.TESTHUB_ADMIN_TOKEN)
      if (a.length !== b.length || !timingSafeEqual(a, b)) return done(401, { error: 'unauthorized' })

      if (pathname === '/api/admin/review/list' && method === 'GET') {
        const status = query.status || 'needs_review'
        const subject = query.subject || null
        if (subject && !SUBJECTS.has(subject)) return done(400, { error: 'unknown subject' })
        const limit = Math.min(Math.max(Number(query.limit || 10) || 10, 1), 25)
        const offset = Math.max(Number(query.offset || 0) || 0, 0)
        return done(200, listReviewItems({ status, subject, limit, offset }))
      }
      if (pathname === '/api/admin/review/summary' && method === 'GET') return done(200, reviewSummary())
      if (pathname === '/api/admin/review/status' && method === 'POST') {
        const parsed = parseBody(body)
        if (parsed.error) return json(parsed.error.status, parsed.error.body, cors)
        const { question_id, action, note } = parsed.value
        if (typeof question_id !== 'string' || !question_id.trim()) return done(400, { error: 'question_id required' })
        try {
          const item = setReview({ question_id: question_id.trim(), action, note: typeof note === 'string' ? note : null })
          return done(200, { ok: true, item })
        } catch (e) {
          return done(e.code === 'gate' ? 409 : 400, { error: rpcError(e) })
        }
      }
      if (pathname === '/api/admin/review/verify-key' && method === 'POST') {
        const parsed = parseBody(body)
        if (parsed.error) return json(parsed.error.status, parsed.error.body, cors)
        const { question_id, answer, source } = parsed.value
        if (typeof question_id !== 'string' || !question_id.trim()) return done(400, { error: 'question_id required' })
        try {
          const item = verifyKey({ question_id: question_id.trim(), answer, key_source: typeof source === 'string' ? source : null })
          return done(200, { ok: true, item })
        } catch (e) {
          return done(400, { error: rpcError(e) })
        }
      }
      return done(404, { error: 'not_found' })
    }

    // ---------- Authenticated user endpoints (analytics, mistakes, recommendations, test generation) ----------
    if (pathname.startsWith('/api/analytics') || pathname.startsWith('/api/recommendations') || pathname.startsWith('/api/mistakes') || pathname.startsWith('/api/test/')) {
      const who = await callerFor(env, headers)
      if (who.error) return who.error
      const c = who.client

      // GET /api/analytics — performance analytics and topic mastery
      if (pathname === '/api/analytics' && method === 'GET') {
        const { data, error } = await c.rpc('get_analytics_summary')
        if (error) return done(statusFor(error), { error: rpcError(error) })
        return done(200, data)
      }

      // GET /api/recommendations — AI-driven study recommendations
      if (pathname === '/api/recommendations' && method === 'GET') {
        const { data, error } = await c.rpc('get_recommendations')
        if (error) return done(statusFor(error), { error: rpcError(error) })
        return done(200, { recommendations: data || [] })
      }

      // GET /api/mistakes — mistake tracking and review
      if (pathname === '/api/mistakes' && method === 'GET') {
        const reviewed = query.reviewed !== undefined ? query.reviewed === 'true' : null
        const limit = Math.min(Math.max(Number(query.limit || 50) || 50, 1), 200)
        const { data, error } = await c.rpc('get_mistakes', { p_reviewed: reviewed, p_limit: limit })
        if (error) return done(statusFor(error), { error: rpcError(error) })
        return done(200, { mistakes: data || [] })
      }

      // POST /api/test/generate — generate a new test/attempt
      if (pathname === '/api/test/generate' && method === 'POST') {
        const parsed = parseBody(body)
        if (parsed.error) return json(parsed.error.status, parsed.error.body, cors)
        const config = parsed.value
        const { test_type, subjects, topics, difficulties, question_count, time_limit_minutes, use_weak_topics } = config

        const { data, error } = await c.rpc('generate_test', {
          p_test_type: test_type,
          p_subjects: subjects || null,
          p_topics: topics || null,
          p_difficulties: difficulties || null,
          p_question_count: question_count || 30,
          p_time_limit_minutes: time_limit_minutes || 60,
          p_use_weak_topics: use_weak_topics || false,
        })
        if (error) return done(statusFor(error), { error: rpcError(error) })
        return done(200, data)
      }
    }

    return done(404, { error: 'not_found' })
  }
}
