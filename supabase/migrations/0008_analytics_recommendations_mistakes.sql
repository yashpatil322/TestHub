-- Migration 0008: Analytics, recommendations, mistakes, and test generation
-- Provides user-facing RPC functions for tracking performance and generating tests

-- ============================================================================
-- ANALYTICS SUMMARY
-- ============================================================================

CREATE OR REPLACE FUNCTION get_analytics_summary()
RETURNS JSON
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSON;
  uid UUID := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  SELECT json_build_object(
    'overall_accuracy', (
      SELECT COALESCE(
        AVG(
          CASE
            WHEN aa.response = q.answer THEN 1.0
            ELSE 0.0
          END
        ),
        0
      )
      FROM attempt_answers aa
      JOIN attempts a ON a.attempt_id = aa.attempt_id
      JOIN questions q ON q.question_id = aa.question_id
      WHERE a.user_id = uid
        AND a.status = 'completed'
    ),
    'total_attempts', (
      SELECT COUNT(*)
      FROM attempts
      WHERE user_id = uid
    ),
    'total_questions_answered', (
      SELECT COUNT(*)
      FROM attempt_answers aa
      JOIN attempts a ON a.attempt_id = aa.attempt_id
      WHERE a.user_id = uid
    ),
    'by_subject', (
      SELECT COALESCE(
        json_agg(
          json_build_object(
            'subject', subject,
            'attempts', cnt,
            'accuracy', acc
          )
          ORDER BY subject
        ),
        '[]'::json
      )
      FROM (
        SELECT
          q.subject,
          COUNT(*) as cnt,
          AVG(
            CASE
              WHEN aa.response = q.answer THEN 1.0
              ELSE 0.0
            END
          ) as acc
        FROM attempt_answers aa
        JOIN attempts a ON a.attempt_id = aa.attempt_id
        JOIN questions q ON q.question_id = aa.question_id
        WHERE a.user_id = uid
          AND a.status = 'completed'
        GROUP BY q.subject
      ) sub
    ),
    'by_topic', (
      SELECT COALESCE(
        json_agg(
          json_build_object(
            'topic', topic_slug,
            'attempts', cnt,
            'accuracy', acc
          )
          ORDER BY acc DESC
        ),
        '[]'::json
      )
      FROM (
        SELECT
          q.topic_slug,
          COUNT(*) as cnt,
          AVG(
            CASE
              WHEN aa.response = q.answer THEN 1.0
              ELSE 0.0
            END
          ) as acc
        FROM attempt_answers aa
        JOIN attempts a ON a.attempt_id = aa.attempt_id
        JOIN questions q ON q.question_id = aa.question_id
        WHERE a.user_id = uid
          AND a.status = 'completed'
          AND q.topic_slug IS NOT NULL
        GROUP BY q.topic_slug
        HAVING COUNT(*) >= 3
      ) sub
    ),
    'recent_attempts', (
      SELECT COALESCE(
        json_agg(
          json_build_object(
            'attempt_id', attempt_id,
            'test_id', test_id,
            'mode', mode,
            'score', score,
            'max_score', max_score,
            'started_at', started_at,
            'submitted_at', submitted_at
          )
          ORDER BY started_at DESC
        ),
        '[]'::json
      )
      FROM (
        SELECT *
        FROM attempts
        WHERE user_id = uid
        ORDER BY started_at DESC
        LIMIT 10
      ) sub
    )
  ) INTO result;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION get_analytics_summary() TO authenticated;

-- ============================================================================
-- RECOMMENDATIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION get_recommendations()
RETURNS TABLE(
  recommendation_type TEXT,
  topic TEXT,
  reason TEXT,
  priority INTEGER,
  suggested_action TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not authorized';
    RETURN;
  END IF;

  RETURN QUERY
  WITH weak_topics AS (
    SELECT
      q.topic_slug,
      COUNT(*) as attempts,
      AVG(
        CASE
          WHEN aa.response = q.answer THEN 1.0
          ELSE 0.0
        END
      ) as accuracy
    FROM attempt_answers aa
    JOIN attempts a ON a.attempt_id = aa.attempt_id
    JOIN questions q ON q.question_id = aa.question_id
    WHERE a.user_id = uid
      AND a.status = 'completed'
      AND q.topic_slug IS NOT NULL
    GROUP BY q.topic_slug
    HAVING COUNT(*) >= 5
  )
  SELECT
    'weak_topic'::TEXT,
    wt.topic_slug,
    format('Low accuracy (%.1f%%) across %s questions', wt.accuracy * 100, wt.attempts),
    CASE
      WHEN wt.accuracy < 0.5 THEN 1
      WHEN wt.accuracy < 0.7 THEN 2
      ELSE 3
    END::INTEGER as priority,
    format('Review %s questions on %s', wt.attempts, wt.topic_slug)
  FROM weak_topics wt
  WHERE wt.accuracy < 0.7
  ORDER BY wt.accuracy ASC
  LIMIT 10;
END;
$$;

GRANT EXECUTE ON FUNCTION get_recommendations() TO authenticated;

-- ============================================================================
-- MISTAKES
-- ============================================================================

CREATE OR REPLACE FUNCTION get_mistakes(
  p_reviewed BOOLEAN DEFAULT NULL,
  p_limit INTEGER DEFAULT 50
)
RETURNS TABLE(
  mistake_id UUID,
  question_id TEXT,
  subject TEXT,
  topic TEXT,
  question_text TEXT,
  user_answer TEXT,
  correct_answer TEXT,
  attempted_at TIMESTAMPTZ,
  reviewed BOOLEAN,
  reviewed_at TIMESTAMPTZ,
  notes TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not authorized';
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    m.mistake_id,
    m.question_id,
    q.subject,
    q.topic,
    q.question_text,
    m.user_answer,
    q.answer as correct_answer,
    m.created_at as attempted_at,
    m.reviewed,
    m.reviewed_at,
    m.notes
  FROM mistakes m
  JOIN questions q ON q.question_id = m.question_id
  WHERE m.user_id = uid
    AND (p_reviewed IS NULL OR m.reviewed = p_reviewed)
  ORDER BY m.created_at DESC
  LIMIT p_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION get_mistakes(BOOLEAN, INTEGER) TO authenticated;

-- ============================================================================
-- TEST GENERATION
-- ============================================================================

CREATE OR REPLACE FUNCTION generate_test(
  p_test_type TEXT,
  p_subjects TEXT[] DEFAULT NULL,
  p_topics TEXT[] DEFAULT NULL,
  p_difficulties INTEGER[] DEFAULT NULL,
  p_question_count INTEGER DEFAULT 30,
  p_time_limit_minutes INTEGER DEFAULT 60,
  p_use_weak_topics BOOLEAN DEFAULT false
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSON;
  uid UUID := auth.uid();
  new_attempt_id UUID;
  selected_questions UUID[];
  weak_topics TEXT[];
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  -- Create a new attempt (attempts table requires test_id, mode, question_ids, time_limit_seconds)
  INSERT INTO attempts (user_id, test_id, mode, question_ids, time_limit_seconds, status)
  VALUES (uid, 'custom_' || gen_random_uuid()::text, 'mock', '[]'::jsonb, p_time_limit_minutes * 60, 'in_progress')
  RETURNING attempt_id INTO new_attempt_id;

  -- If using weak topics, find topics with accuracy < 0.7
  IF p_use_weak_topics AND p_test_type = 'weak_topics' THEN
    SELECT ARRAY_AGG(topic_slug)
    INTO weak_topics
    FROM (
      SELECT
        q.topic_slug,
        AVG(
          CASE
            WHEN aa.response = q.answer THEN 1.0
            ELSE 0.0
          END
        ) as accuracy
      FROM attempt_answers aa
      JOIN attempts a ON a.attempt_id = aa.attempt_id
      JOIN questions q ON q.question_id = aa.question_id
      WHERE a.user_id = uid
        AND a.status = 'completed'
        AND q.topic_slug IS NOT NULL
      GROUP BY q.topic_slug
      HAVING COUNT(*) >= 3
    ) sub
    WHERE accuracy < 0.7;
  END IF;

  -- Select questions matching criteria
  SELECT ARRAY_AGG(q.question_id)
  INTO selected_questions
  FROM (
    SELECT
      q.question_id
    FROM questions q
    WHERE q.bank_status = 'active'
      AND q.review_status = 'approved'
      AND (p_subjects IS NULL OR q.subject = ANY(p_subjects))
      AND (
        (p_topics IS NOT NULL AND q.topic_slug = ANY(p_topics))
        OR (weak_topics IS NOT NULL AND q.topic_slug = ANY(weak_topics))
        OR (p_topics IS NULL AND weak_topics IS NULL)
      )
      AND q.topic_slug = ANY(COALESCE(p_topics, weak_topics, ARRAY[]::text[]))
    ORDER BY random()
    LIMIT p_question_count
  ) q;

  -- If we got fewer questions than requested, fill with random approved questions
  IF selected_questions IS NULL OR array_length(selected_questions, 1) < p_question_count THEN
    SELECT ARRAY_AGG(q.question_id)
    INTO selected_questions
    FROM (
      SELECT question_id
      FROM questions
      WHERE bank_status = 'active'
        AND review_status = 'approved'
        AND (selected_questions IS NULL OR question_id != ALL(selected_questions))
      ORDER BY random()
      LIMIT p_question_count - COALESCE(array_length(selected_questions, 1), 0)
    ) q;
  END IF;

  -- Record the questions for this attempt
  IF selected_questions IS NOT NULL AND array_length(selected_questions, 1) > 0 THEN
    INSERT INTO attempt_questions (attempt_id, question_id, question_order)
    SELECT
      new_attempt_id,
      qid,
      ROW_NUMBER() OVER (ORDER BY qid)
    FROM unnest(selected_questions) AS qid;
  END IF;

  SELECT json_build_object(
    'attempt_id', new_attempt_id,
    'question_count', COALESCE(array_length(selected_questions, 1), 0),
    'time_limit_minutes', p_time_limit_minutes,
    'subjects', p_subjects,
    'topics', COALESCE(p_topics, weak_topics),
    'max_score', COALESCE(array_length(selected_questions, 1), 0) * 4
  ) INTO result;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION generate_test(TEXT, TEXT[], TEXT[], INTEGER[], INTEGER, INTEGER, BOOLEAN) TO authenticated;

-- ============================================================================
-- MISTAKES TABLE (if not already created)
-- ============================================================================

CREATE TABLE IF NOT EXISTS mistakes (
  mistake_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(question_id) ON DELETE CASCADE,
  user_answer TEXT NOT NULL,
  reviewed BOOLEAN NOT NULL DEFAULT false,
  reviewed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_mistakes_user_id ON mistakes(user_id);
CREATE INDEX IF NOT EXISTS idx_mistakes_reviewed ON mistakes(user_id, reviewed) WHERE reviewed = false;

ALTER TABLE mistakes ENABLE ROW LEVEL SECURITY;

CREATE POLICY mistakes_select_own ON mistakes
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY mistakes_insert_own ON mistakes
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY mistakes_update_own ON mistakes
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());