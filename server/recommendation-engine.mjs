// Phase 3: Recommendation engine
// Analyzes student performance and generates actionable recommendations.
// Runs locally or as a background worker; never inside Vercel request handlers.

import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

const dbPath = process.env.TESTHUB_DB || 'ingest/out/testhub.db';
const db = new DatabaseSync(dbPath);

/**
 * Compute mastery score for a topic based on accuracy, sample size, and recency.
 * Returns 0-1 score (0=weak, 1=strong).
 */
function computeMasteryScore(stats) {
  const { totalQuestions, correctQuestions, accuracy, lastAttemptAt } = stats;

  // Need at least 5 questions to compute mastery
  if (totalQuestions < 5) return null;

  // Base score from accuracy (0-1)
  let score = accuracy !== null ? accuracy : 0;

  // Confidence factor: more questions = higher confidence
  const confidenceFactor = Math.min(totalQuestions / 50, 1.0); // caps at 50 questions

  // Recency factor: recent attempts weigh more
  let recencyFactor = 1.0;
  if (lastAttemptAt) {
    const daysSince = (Date.now() - new Date(lastAttemptAt).getTime()) / (1000 * 60 * 60 * 24);
    // Decay over 30 days: factor = 1.0 for recent, 0.5 for 30+ days old
    recencyFactor = Math.max(0.5, 1.0 - (daysSince / 60));
  }

  // Weighted score
  score = score * confidenceFactor * recencyFactor;

  // Normalize to 0-1
  return Math.max(0, Math.min(1, score));
}

/**
 * Analyze topic mastery for a user and generate recommendations.
 */
function analyzeUser(userId) {
  console.log(`Analyzing user: ${userId}`);

  // Get all topic stats for this user
  const topicStats = db.prepare(`
    SELECT
      tm.topic_slug,
      tm.subject,
      tm.total_questions,
      tm.correct_questions,
      tm.incorrect_questions,
      tm.accuracy,
      tm.avg_time_seconds,
      tm.last_attempt_at
    FROM topic_mastery tm
    WHERE tm.user_id = ?
  `).all(userId);

  console.log(`Found ${topicStats.length} topics with attempt data`);

  // Compute mastery scores
  const topicsWithMastery = topicStats.map(topic => ({
    ...topic,
    masteryScore: computeMasteryScore(topic)
  }));

  // Separate weak topics (mastery < 0.6) from strong topics
  const weakTopics = topicsWithMastery
    .filter(t => t.masteryScore !== null && t.masteryScore < 0.6)
    .sort((a, b) => a.masteryScore - b.masteryScore);

  const strongTopics = topicsWithMastery
    .filter(t => t.masteryScore !== null && t.masteryScore >= 0.8)
    .sort((a, b) => b.masteryScore - a.masteryScore);

  console.log(`Weak topics: ${weakTopics.length}, Strong topics: ${strongTopics.length}`);

  // Generate recommendations
  const recommendations = [];

  // 1. Practice weak topics
  for (const topic of weakTopics.slice(0, 5)) {
    const accuracy = topic.accuracy ? (topic.accuracy * 100).toFixed(1) : '0';
    recommendations.push({
      user_id: userId,
      rec_type: 'practice',
      topic_slug: topic.topic_slug,
      subject: topic.subject,
      difficulty: null, // mixed
      reason: `You scored ${accuracy}% on ${topic.subject} — ${topic.topic_slug}. Practice more questions to improve.`,
      priority: Math.round((1 - topic.masteryScore) * 10), // inverse of mastery
      sample_size: topic.total_questions,
      confidence: topic.total_questions >= 20 ? 'high' : topic.total_questions >= 10 ? 'medium' : 'low'
    });
  }

  // 2. Revision for strong topics (spaced repetition)
  for (const topic of strongTopics.slice(0, 3)) {
    if (topic.lastAttemptAt) {
      const daysSince = (Date.now() - new Date(topic.lastAttemptAt).getTime()) / (1000 * 60 * 60 * 24);
      // Recommend revision if last practiced > 14 days ago
      if (daysSince > 14) {
        recommendations.push({
          user_id: userId,
          rec_type: 'revision',
          topic_slug: topic.topic_slug,
          subject: topic.subject,
          difficulty: null,
          reason: `It's been ${Math.round(daysSince)} days since you practiced ${topic.subject} — ${topic.topic_slug}. Quick revision to keep it fresh.`,
          priority: 3, // lower priority than weak topics
          sample_size: topic.total_questions,
          confidence: 'high'
        });
      }
    }
  }

  // 3. Chapter test recommendation (if student has attempted enough questions overall)
  const totalQuestions = db.prepare(`
    SELECT COALESCE(SUM(total_questions), 0) as total FROM topic_mastery WHERE user_id = ?
  `).get(userId).total;

  if (totalQuestions >= 100) {
    recommendations.push({
      user_id: userId,
      rec_type: 'chapter_test',
      topic_slug: null, // all topics
      subject: null, // mixed
      difficulty: null,
      reason: `You've completed ${totalQuestions} questions. Take a full chapter test to assess your overall readiness.`,
      priority: 4,
      sample_size: totalQuestions,
      confidence: 'high'
    });
  }

  console.log(`Generated ${recommendations.length} recommendations`);

  // Insert recommendations into database
  const insertRec = db.prepare(`
    INSERT INTO recommendations (
      recommendation_id, user_id, rec_type, topic_slug, subject, difficulty,
      reason, priority, sample_size, confidence, generated_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now', '+7 days'))
  `);

  let inserted = 0;
  for (const rec of recommendations) {
    try {
      insertRec.run(
        crypto.randomUUID(),
        rec.user_id,
        rec.rec_type,
        rec.topic_slug,
        rec.subject,
        rec.difficulty,
        rec.reason,
        rec.priority,
        rec.sample_size,
        rec.confidence
      );
      inserted++;
    } catch (err) {
      console.error(`Error inserting recommendation:`, err.message);
    }
  }

  console.log(`Inserted ${inserted} recommendations`);

  return {
    userId,
    topicsAnalyzed: topicStats.length,
    weakTopics: weakTopics.length,
    strongTopics: strongTopics.length,
    recommendationsGenerated: recommendations.length,
    recommendationsInserted: inserted
  };
}

/**
 * Main: analyze all users with attempt data.
 */
function main() {
  console.log('=== Recommendation Engine ===\n');

  // Get all users with topic mastery data
  const users = db.prepare(`
    SELECT DISTINCT user_id FROM topic_mastery WHERE total_questions >= 5
  `).all();

  console.log(`Found ${users.length} users with attempt data\n`);

  if (users.length === 0) {
    console.log('No users to analyze. Run practice sessions first.');
    return;
  }

  const results = [];
  for (const row of users) {
    const result = analyzeUser(row.user_id);
    results.push(result);
    console.log(''); // blank line between users
  }

  // Summary
  console.log('=== Summary ===');
  console.log(`Users analyzed: ${results.length}`);
  console.log(`Total recommendations generated: ${results.reduce((sum, r) => sum + r.recommendationsGenerated, 0)}`);
  console.log(`Total recommendations inserted: ${results.reduce((sum, r) => sum + r.recommendationsInserted, 0)}`);
}

main();
