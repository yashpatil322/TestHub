// Phase 3: Test generator — creates tests based on configuration
// Runs locally; returns test metadata and question IDs.

import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

const dbPath = process.env.TESTHUB_DB || 'ingest/out/testhub.db';
const db = new DatabaseSync(dbPath);

/**
 * Generate a test based on configuration.
 * Returns { attempt_id, question_ids, time_limit_seconds, ... }
 */
export function generateTest(userId, config) {
  const {
    test_type,
    subjects = [],
    topics = [],
    difficulties = [],
    question_count = 30,
    time_limit_minutes = 60,
    use_weak_topics = false
  } = config;

  console.log(`Generating ${test_type} test for user ${userId}`);

  // Build query filters
  const filters = [];
  const params = [];

  // Only include questions that are approved and in bank
  filters.push(`q.review_status = 'approved'`);
  filters.push(`q.bank_status = 'in_bank'`);
  filters.push(`q.answer IS NOT NULL`); // must have verified answer

  if (subjects.length > 0) {
    filters.push(`q.subject IN (${subjects.map(() => '?').join(',')})`);
    params.push(...subjects);
  }

  if (topics.length > 0) {
    filters.push(`q.topic_slug IN (${topics.map(() => '?').join(',')})`);
    params.push(...topics);
  }

  if (difficulties.length > 0) {
    filters.push(`q.difficulty IN (${difficulties.map(() => '?').join(',')})`);
    params.push(...difficulties);
  }

  // If using weak topics, get them from topic_mastery
  if (use_weak_topics) {
    const weakTopics = db.prepare(`
      SELECT topic_slug, subject
      FROM topic_mastery
      WHERE user_id = ? AND total_questions >= 5 AND mastery_score < 0.6
      ORDER BY mastery_score ASC
      LIMIT 5
    `).all(userId);

    if (weakTopics.length > 0) {
      const topicSlugs = weakTopics.map(t => t.topic_slug);
      filters.push(`q.topic_slug IN (${topicSlugs.map(() => '?').join(',')})`);
      params.push(...topicSlugs);
      console.log(`Using ${weakTopics.length} weak topics`);
    }
  }

  const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';

  // Count available questions
  const countQuery = `
    SELECT COUNT(*) as total FROM questions q
    ${whereClause}
  `;
  const available = db.prepare(countQuery).get(...params).total;

  console.log(`Available questions: ${available}`);

  if (available === 0) {
    throw new Error('No questions available for the specified criteria');
  }

  // Limit question count
  const actualCount = Math.min(question_count, available);

  // Select random questions
  const selectQuery = `
    SELECT q.question_id, q.subject, q.topic_slug, q.difficulty, q.marks
    FROM questions q
    ${whereClause}
    ORDER BY RANDOM()
    LIMIT ?
  `;
  params.push(actualCount);

  const questions = db.prepare(selectQuery).all(...params);

  console.log(`Selected ${questions.length} questions`);

  // Create attempt record
  const attemptId = crypto.randomUUID();
  const timeLimitSeconds = time_limit_minutes * 60;
  const maxScore = questions.reduce((sum, q) => sum + (q.marks || 1), 0);

  db.prepare(`
    INSERT INTO attempts (
      attempt_id, user_id, test_id, mode, subject, question_ids,
      started_at, time_limit_seconds, status, answers, score, max_score
    ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, 'in_progress', '{}', NULL, ?)
  `).run(
    attemptId,
    userId,
    `test-${Date.now()}`,
    test_type,
    subjects.length > 0 ? subjects.join(',') : null,
    JSON.stringify(questions.map(q => q.question_id)),
    timeLimitSeconds,
    maxScore
  );

  console.log(`Created attempt: ${attemptId}`);

  return {
    attempt_id: attemptId,
    question_count: questions.length,
    time_limit_minutes,
    subjects: [...new Set(questions.map(q => q.subject))],
    topics: [...new Set(questions.filter(q => q.topic_slug).map(q => q.topic_slug))],
    max_score: maxScore,
    questions_preview: questions.slice(0, 5).map(q => ({
      question_id: q.question_id,
      subject: q.subject,
      topic_slug: q.topic_slug,
      difficulty: q.difficulty
    }))
  };
}

// CLI interface for testing
if (import.meta.url === `file://${process.argv[1]}`) {
  const userId = process.argv[2] || 'test-user';
  const config = {
    test_type: 'chapter',
    question_count: 30,
    time_limit_minutes: 60
  };

  try {
    const result = generateTest(userId, config);
    console.log('\n=== Generated Test ===');
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}
