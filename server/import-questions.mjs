// Phase 3: Question import with fingerprinting and duplicate detection
// Imports questions from questions_enhanced.jsonl into SQLite with dedup logic.

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import crypto from 'node:crypto';

const dbPath = process.env.TESTHUB_DB || 'ingest/out/testhub.db';
const questionsPath = 'ingest/out/questions_enhanced.jsonl';

console.log(`Opening database: ${dbPath}`);
const db = new DatabaseSync(dbPath);

// Create fingerprint and family tables if they don't exist (SQLite local schema)
db.exec(`
  CREATE TABLE IF NOT EXISTS question_fingerprints (
    question_id TEXT PRIMARY KEY,
    text_fingerprint TEXT,
    option_fingerprint TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_text_fp ON question_fingerprints(text_fingerprint);
  CREATE INDEX IF NOT EXISTS idx_option_fp ON question_fingerprints(option_fingerprint);

  CREATE TABLE IF NOT EXISTS question_families (
    family_id TEXT PRIMARY KEY,
    family_slug TEXT UNIQUE,
    description TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS question_family_members (
    family_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    relationship TEXT DEFAULT 'variant',
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (family_id, question_id)
  );

  CREATE TABLE IF NOT EXISTS import_runs (
    import_id TEXT PRIMARY KEY,
    started_at TEXT DEFAULT (datetime('now')),
    completed_at TEXT,
    source_file TEXT,
    question_count INTEGER DEFAULT 0,
    new_questions INTEGER DEFAULT 0,
    exact_duplicates INTEGER DEFAULT 0,
    malformed INTEGER DEFAULT 0,
    status TEXT DEFAULT 'running',
    error_message TEXT
  );
`);

console.log(`Reading enhanced questions from ${questionsPath}...`);
const questionsData = readFileSync(questionsPath, 'utf-8');
const questions = questionsData.split('\n').filter(l => l.trim()).map(JSON.parse);

console.log(`Processing ${questions.length} questions...`);

// Track stats
const importId = crypto.randomUUID();
let newQuestions = 0;
let exactDuplicates = 0;
let malformed = 0;

// Insert import run record
db.prepare(`
  INSERT INTO import_runs (import_id, source_file, question_count)
  VALUES (?, ?, ?)
`).run(importId, questionsPath, questions.length);

// Prepare statements
const insertQuestion = db.prepare(`
  INSERT INTO questions (
    question_id, source_id, question_number, subject, question_text, raw_text,
    options, answer, question_type, has_math, table_like, quality, quality_issues,
    origin, licence_status, review_status, bank_status, topic_slug, difficulty,
    marks, negative_marks, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const insertFingerprint = db.prepare(`
  INSERT INTO question_fingerprints (question_id, text_fingerprint, option_fingerprint)
  VALUES (?, ?, ?)
`);

const selectByFingerprint = db.prepare(`
  SELECT question_id FROM question_fingerprints WHERE text_fingerprint = ?
`);

// Process each question
for (const q of questions) {
  try {
    // Validate required fields
    if (!q.question_id || !q.question_text) {
      malformed++;
      continue;
    }

    // Check if this is a duplicate (by text fingerprint)
    const existingDup = selectByFingerprint.get(q.text_fingerprint);
    if (existingDup) {
      // This is an exact duplicate — skip insertion but log it
      exactDuplicates++;
      continue;
    }

    // Insert new question
    insertQuestion.run(
      q.question_id,
      q.source_id,
      q.question_number || 0,
      q.subject || 'Unknown',
      q.question_text,
      q.raw_text || q.question_text,
      q.options ? JSON.stringify(q.options) : null,
      q.answer || null,
      q.question_type || 'mcq_single',
      q.has_math ? 1 : 0,
      q.table_like ? 1 : 0,
      q.quality || 'needs_review',
      JSON.stringify(q.quality_issues || []),
      q.origin || 'cet_cell_paper',
      q.licence_status || 'unverified',
      q.review_status || 'needs_review',
      q.bank_status || 'staged',
      q.topic_slug || null,
      q.difficulty || null,
      q.marks || 1,
      q.negative_marks || 0,
      new Date().toISOString()
    );

    // Insert fingerprint
    insertFingerprint.run(
      q.question_id,
      q.text_fingerprint,
      q.option_fingerprint || null
    );

    newQuestions++;

    if (newQuestions % 1000 === 0) {
      console.log(`  Imported ${newQuestions} new questions...`);
    }

  } catch (err) {
    console.error(`Error processing question ${q.question_id}:`, err.message);
    malformed++;
  }
}

// Update import run record
db.prepare(`
  UPDATE import_runs
  SET completed_at = datetime('now'),
      new_questions = ?,
      exact_duplicates = ?,
      malformed = ?,
      status = 'completed'
  WHERE import_id = ?
`).run(newQuestions, exactDuplicates, malformed, importId);

console.log('\n=== Import complete ===');
console.log(`New questions: ${newQuestions}`);
console.log(`Exact duplicates skipped: ${exactDuplicates}`);
console.log(`Malformed/invalid: ${malformed}`);
console.log(`Import ID: ${importId}`);

db.close();
