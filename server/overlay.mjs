// Review overlay for the local dev bank.
// The extracted SQLite bank (ingest/out/testhub.db) is READ-ONLY evidence of what was
// extracted. Human review decisions are recorded in this overlay instead of rewriting
// that evidence: server/data/review_overlay.json holds per-question decisions plus an
// append-only audit log. Every review field beyond the raw extraction therefore has an
// explicit, auditable provenance. Nothing in here grants answer keys to real data.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDb } from './db.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OVERLAY = process.env.TESTHUB_OVERLAY || path.join(__dirname, 'data', 'review_overlay.json')

const empty = () => ({ version: 1, questions: {}, audit: [] })

let cache = null
export function loadOverlay() {
  if (cache) return cache
  try {
    cache = JSON.parse(fs.readFileSync(OVERLAY, 'utf8'))
  } catch {
    cache = empty()
  }
  if (!cache.questions) cache.questions = {}
  if (!Array.isArray(cache.audit)) cache.audit = []
  return cache
}

const persist = () => {
  fs.mkdirSync(path.dirname(OVERLAY), { recursive: true })
  const tmp = OVERLAY + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2))
  fs.renameSync(tmp, OVERLAY)
}

const log = (entry) => {
  cache.audit.push({ at: new Date().toISOString(), ...entry })
}

export const REVIEW_ACTIONS = ['approve', 'reject', 'reset', 'set_key', 'promote']

export function reviewSummary() {
  const o = loadOverlay()
  const questions = Object.values(o.questions)
  return {
    reviewed: questions.length,
    approved: questions.filter(q => q.review_status === 'approved').length,
    rejected: questions.filter(q => q.review_status === 'rejected').length,
    promoted: questions.filter(q => q.bank_status === 'in_bank').length,
    keys_verified: questions.filter(q => q.answer_verified).length,
    audit_entries: o.audit.length,
  }
}

export function listAudit() {
  return [...loadOverlay().audit].reverse()
}

// Unified view: raw extraction plus overlay decisions.
export function listReviewItems({ subject = null, status = 'needs_review', limit = 25, offset = 0 } = {}) {
  const d = getDb()
  const o = loadOverlay()
  const rows = d.prepare(
    `select q.question_id, q.question_number, q.subject, q.question_text, q.options, s.year, s.stream, s.licence_status as source_licence_status
     from questions q join sources s on s.source_id = q.source_id
     where q.question_id in (
       select question_id from questions
       where length(question_text) >= 40 and options is not null and options != 'null'
       limit 2000
     )
     order by q.rowid`
  ).all()
  const items = rows.map(r => {
    const ov = o.questions[r.question_id] || {}
    return {
      question_id: r.question_id,
      question_number: r.question_number,
      subject: r.subject,
      question_text: r.question_text,
      options: r.options ? JSON.parse(r.options) : null,
      year: r.year,
      stream: r.stream,
      source_licence_status: r.source_licence_status,
      review_status: ov.review_status || 'needs_review',
      bank_status: ov.bank_status || 'staged',
      answer: ov.answer ?? null,
      answer_verified: ov.answer_verified === true,
      answer_source: ov.answer_source ?? null,
      reviewed_at: ov.reviewed_at ?? null,
      reviewed_by: ov.reviewed_by ?? null,
    }
  }).filter(it => (!subject || it.subject === subject) && (!status || it.review_status === status))
  return { total: items.length, items: items.slice(offset, offset + limit) }
}

// Apply a review action. Throws an Error with .code in {validation, missing, gate, not_found}.
export function applyAction({ question_id, action, answer, key_source, note, reviewer }) {
  if (!question_id || typeof question_id !== 'string') {
    const e = new Error('question_id is required'); e.code = 'validation'; throw e
  }
  if (!REVIEW_ACTIONS.includes(action)) {
    const e = new Error(`unknown action (${REVIEW_ACTIONS.join('|')})`); e.code = 'validation'; throw e
  }
  const d = getDb()
  const raw = d.prepare('select question_id from questions where question_id = ?').get(question_id)
  if (!raw) {
    const e = new Error('question not found'); e.code = 'not_found'; throw e
  }
  const reviewerId = reviewer || 'local-admin'
  const o = loadOverlay()
  const cur = o.questions[question_id] || {
    review_status: 'needs_review', bank_status: 'staged',
    answer: null, answer_verified: false, answer_source: null,
  }
  const next = { ...cur }
  switch (action) {
    case 'approve': next.review_status = 'approved'; break
    case 'reject':  next.review_status = 'rejected'; break
    case 'reset':   next.review_status = 'needs_review'; break
    case 'set_key':
      if (!['A', 'B', 'C', 'D'].includes(answer)) {
        const e = new Error('answer must be one of A, B, C, D'); e.code = 'validation'; throw e
      }
      if (!key_source || typeof key_source !== 'string' || key_source.trim().length < 3) {
        const e = new Error('key_source (provenance of the official key) is required, min 3 chars'); e.code = 'validation'; throw e
      }
      next.answer = answer
      next.answer_verified = true
      next.answer_source = key_source.trim()
      next.answer_verified_at = new Date().toISOString()
      next.answer_verified_by = reviewerId
      break
    case 'promote':
      if (next.review_status !== 'approved') {
        const e = new Error('promotion gate: review_status must be approved'); e.code = 'gate'; throw e
      }
      if (!next.answer_verified || !next.answer) {
        const e = new Error('promotion gate: verified answer key required (set_key first)'); e.code = 'gate'; throw e
      }
      next.bank_status = 'in_bank'
      break
  }
  next.reviewed_at = new Date().toISOString()
  next.reviewed_by = reviewerId
  o.questions[question_id] = next
  log({ question_id, action, before: cur, after: next, note: note || null, reviewer: reviewerId })
  persist()
  return next
}

export function setReview({ question_id, action, ...rest }) { return applyAction({ question_id, action, ...rest }) }
export function verifyKey({ question_id, answer, key_source, ...rest }) {
  return applyAction({ question_id, action: 'set_key', answer, key_source, ...rest })
}
