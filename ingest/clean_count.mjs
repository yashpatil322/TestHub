import { DatabaseSync } from 'node:sqlite'
const db = new DatabaseSync(new URL('./out/testhub.db', import.meta.url), { readonly: true })
const rows = db.prepare('select question_id, subject, question_text, options from questions').all()
const clean = []
for (const r of rows) {
  const t = (r.question_text || '').trim()
  if (t.length < 40) continue
  if (/\(A\)/.test(t)) continue
  let opts = null
  try { opts = JSON.parse(r.options) } catch { continue }
  if (!Array.isArray(opts) || opts.length !== 4) continue
  const o = opts.map(x => String(x).trim())
  if (o.some(x => x.length < 1)) continue
  clean.push(r.subject)
}
const by = {}
for (const s of clean) by[s] = (by[s] || 0) + 1
console.log('clean:', clean.length, 'of', rows.length)
console.log(by)
