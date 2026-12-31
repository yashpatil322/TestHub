// Local dev API data layer. Uses the extracted bank (SQLite). Questions remain review_status='needs_review' / bank_status='staged' — UI must label accordingly until reviewed.
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB = process.env.TESTHUB_DB ? path.resolve(process.env.TESTHUB_DB) : path.resolve(__dirname, '../ingest/out/testhub.db')
let db
export function getDb() { if (!db) db = new DatabaseSync(DB, { readonly: true }); return db }
export function bankStats() {
  const d = getDb()
  const total = d.prepare('select count(*) c from questions').get().c
  const papers = d.prepare('select count(*) c from sources').get().c
  const bySubject = d.prepare('select subject, count(*) c from questions group by subject order by c desc').all()
  const byYear = d.prepare('select year, count(*) c from questions q join sources s on s.source_id = q.source_id group by year order by year').all()
  const opt = d.prepare("select count(*) c from questions where options is not null and options != 'null'").get().c
  return { papers, questions: total, optionCoverage: Math.round(1000 * opt / total) / 10, bySubject, byYear, reviewStatus: 'needs_review', licenceStatus: 'unverified' }
}
export function listQuestions({ limit = 10, offset = 0, subject = null, year = null } = {}) {
  const d = getDb()
  const clauses = [], params = []
  if (subject) { clauses.push('q.subject = ?'); params.push(subject) }
  if (year) { clauses.push('s.year = ?'); params.push(year) }
  const where = clauses.length ? 'where ' + clauses.join(' and ') : ''
  return d.prepare(`select q.question_id, q.question_number, q.subject, q.question_text, q.options, s.year, s.stream, s.file_name from questions q join sources s on s.source_id = q.source_id ${where} order by q.rowid limit ? offset ?`).all(...params, limit, offset)
}
export function getQuestionsByIds(ids) {
  const d = getDb()
  const marks = ids.map(() => '?').join(',')
  if (!ids.length) return []
  return d.prepare(`select q.question_id, q.question_number, q.subject, q.question_text, q.options, s.year, s.stream from questions q join sources s on s.source_id = q.source_id where q.question_id in (${marks})`).all(...ids)
}
