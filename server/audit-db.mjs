// Read-only audit of the local development SQLite bank.
// Reports schema, row counts, and the real quality/licence/answer-coverage state.

import { DatabaseSync } from 'node:sqlite';

const dbPath = process.env.TESTHUB_DB || 'ingest/out/testhub.db';
const db = new DatabaseSync(dbPath, { readOnly: true });

console.log(`=== Audit: ${dbPath} ===\n`);

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all();

console.log('--- Tables and row counts ---');
for (const t of tables) {
  const name = t.name;
  try {
    const c = db.prepare(`SELECT COUNT(*) AS c FROM "${name}"`).get();
    console.log(`${name}: ${c.c}`);
  } catch (err) {
    console.log(`${name}: <error: ${err.message}>`);
  }
}

console.log('\n--- questions schema ---');
const cols = db.prepare('PRAGMA table_info(questions)').all();
for (const col of cols) {
  console.log(`  ${col.name} ${col.type}${col.notnull ? ' NOT NULL' : ''}${col.dflt_value !== null ? ` default=${col.dflt_value}` : ''}`);
}

function breakdown(column) {
  console.log(`\n--- questions by ${column} ---`);
  const rows = db
    .prepare(`SELECT ${column} AS k, COUNT(*) AS n FROM questions GROUP BY ${column} ORDER BY n DESC`)
    .all();
  for (const r of rows) {
    console.log(`  ${String(r.k)}: ${r.n}`);
  }
}

breakdown('bank_status');
breakdown('review_status');
breakdown('licence_status');
breakdown('quality');
breakdown('subject');

console.log('\n--- answer key coverage ---');
const withAnswer = db.prepare('SELECT COUNT(*) AS n FROM questions WHERE answer IS NOT NULL AND answer <> \'\'').get();
const total = db.prepare('SELECT COUNT(*) AS n FROM questions').get();
const withOptions = db.prepare("SELECT COUNT(*) AS n FROM questions WHERE options IS NOT NULL AND options <> 'null' AND options <> ''").get();
console.log(`  total: ${total.n}`);
console.log(`  with answer: ${withAnswer.n} (${((withAnswer.n / total.n) * 100).toFixed(1)}%)`);
console.log(`  with options: ${withOptions.n} (${((withOptions.n / total.n) * 100).toFixed(1)}%)`);

console.log('\n--- servable to students (approved + in_bank + answer verified + licensed) ---');
const servable = db.prepare(`
  SELECT COUNT(*) AS n FROM questions
  WHERE review_status = 'approved'
    AND bank_status = 'in_bank'
    AND answer IS NOT NULL AND answer <> ''
    AND licence_status = 'licensed'
`).get();
console.log(`  ${servable.n}`);

console.log('\n--- any question at all that meets servable bar ---');
const anyApproved = db.prepare("SELECT COUNT(*) AS n FROM questions WHERE review_status = 'approved'").get();
console.log(`  approved: ${anyApproved.n}`);
const anyInBank = db.prepare("SELECT COUNT(*) AS n FROM questions WHERE bank_status = 'in_bank'").get();
console.log(`  in_bank: ${anyInBank.n}`);

console.log('\n--- duplicate fingerprints (if table exists) ---');
const hasFp = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='question_fingerprints'").get();
if (hasFp) {
  const fpTotal = db.prepare('SELECT COUNT(*) AS n FROM question_fingerprints').get();
  console.log(`  fingerprint rows: ${fpTotal.n}`);
} else {
  console.log('  question_fingerprints table: ABSENT');
}

const hasLicence = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='source_licences'").get();
console.log(`  source_licences table: ${hasLicence ? 'present' : 'ABSENT'}`);

db.close();
