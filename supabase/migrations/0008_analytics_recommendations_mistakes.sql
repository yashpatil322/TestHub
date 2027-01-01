-- TestHub 0008: student-facing analytics, recommendations, mistakes, and test generation.
--
-- Built on the 0006 substrate (topic_mastery / recommendations / mistake_notebook) and the
-- 0003 attempt lifecycle. Conventions it must honour:
--   * attempts.question_ids is a JSONB array of question_id TEXT values. There is no
--     attempt_questions table; the attempt row itself carries the assignment.
--   * attempt_status enum is not_started|in_progress|submitted|expired (never 'completed').
--   * bank_status enum is staged|in_bank|retired (never 'active'); the student-usable gate is
--     the same as 0003 questions_read_in_bank / start_attempt:
--       in_bank + approved + question licence cleared + source licence cleared
--       + answer_verified + answer not null + options = 4-element array.
--   * test_mode enum is full_mock|sectional|chapter|grand_mock (never 'mock').
--   * No answer key material is ever returned to students; get_mistakes() exposes only the
--     correct_answer of the student's OWN mistake rows, and only for the owner.
--   * Deny-by-default: revoke from public/anon, grant EXECUTE to authenticated only.

-- ============================================================================
-- 1. Student analytics summary (JSON, own data only)
-- ============================================================================

create or replace function public.get_analytics_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;

  return jsonb_build_object(
    'total_attempts', (
      select count(*) from public.attempts
      where user_id = v_uid and status = 'submitted'
    ),
    'total_questions', (
      select coalesce(sum(jsonb_array_length(question_ids)), 0)
      from public.attempts
      where user_id = v_uid and status = 'submitted'
    ),
    'total_score', (
      select coalesce(sum(score), 0)
      from public.attempts
      where user_id = v_uid and status = 'submitted'
    ),
    'total_time_seconds', (
      select coalesce(sum(aa.time_seconds), 0)
      from public.attempt_answers aa
      join public.attempts a on a.attempt_id = aa.attempt_id
      where a.user_id = v_uid and a.status = 'submitted'
    ),
    -- Weak topics straight from the 0006 mastery table (system-maintained).
    'weak_topics', (
      select coalesce(
        jsonb_agg(jsonb_build_object(
          'topic_slug', tm.topic_slug,
          'subject', tm.subject,
          'accuracy', tm.accuracy,
          'total_questions', tm.total_questions,
          'mastery_score', tm.mastery_score
        ) order by tm.mastery_score asc),
        '[]'::jsonb
      )
      from public.topic_mastery tm
      where tm.user_id = v_uid and tm.total_questions >= 5
      limit 10
    ),
    'mistakes_awaiting_review', (
      select count(*) from public.mistake_notebook
      where user_id = v_uid and reviewed = false
    ),
    -- Recent attempts (submitted only; explicit safe columns, no answers jsonb).
    'recent_attempts', (
      select coalesce(
        jsonb_agg(jsonb_build_object(
          'attempt_id', a.attempt_id,
          'mode', a.mode,
          'subject', a.subject,
          'status', a.status,
          'score', a.score,
          'max_score', a.max_score,
          'started_at', a.started_at,
          'submitted_at', a.submitted_at
        ) order by a.started_at desc),
        '[]'::jsonb
      )
      from (select * from public.attempts
            where user_id = v_uid and status = 'submitted'
            order by started_at desc limit 10) a
    )
  );
end;
$$;

-- ============================================================================
-- 2. Recommendations (0006 rows, own + unexpired, no recomputation)
-- ============================================================================

create or replace function public.get_recommendations()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;

  -- Bare jsonb array (the dev-api handler wraps it in `{ recommendations: [...] }`).
  return coalesce(
    (select jsonb_agg(jsonb_build_object(
      'recommendation_id', r.recommendation_id,
      'rec_type', r.rec_type,
      'topic_slug', r.topic_slug,
      'subject', r.subject,
      'difficulty', r.difficulty,
      'reason', r.reason,
      'priority', r.priority,
      'generated_at', r.generated_at,
      'confidence', r.confidence
    ) order by r.priority desc, r.generated_at desc)
    from (select * from public.recommendations
          where user_id = v_uid
            and (expires_at is null or expires_at > now())
          order by priority desc, generated_at desc
          limit 20) r),
    '[]'::jsonb
  );
end;
$$;

-- ============================================================================
-- 3. Mistake notebook (own rows; correct_answer only for the owner)
-- ============================================================================

create or replace function public.get_mistakes(
  p_reviewed boolean default null,
  p_limit int default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'limit must be between 1 and 200';
  end if;

  -- Bare jsonb array (the dev-api handler wraps it in `{ mistakes: [...] }`).
  return coalesce(
    (select jsonb_agg(jsonb_build_object(
      'question_id', m.question_id,
      'attempt_id', m.attempt_id,
      'answered_at', m.answered_at,
      'student_response', m.student_response,
      'correct_answer', m.correct_answer,
      'time_spent_seconds', m.time_spent_seconds,
      'reviewed', m.reviewed
    ) order by m.answered_at desc)
    from (select * from public.mistake_notebook
          where user_id = v_uid
            and (p_reviewed is null or reviewed = p_reviewed)
          order by answered_at desc
          limit p_limit) m),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.mark_mistake_reviewed(
  p_question_id text,
  p_attempt_id uuid,
  p_reviewed boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_rows int;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  update public.mistake_notebook
     set reviewed = p_reviewed,
         reviewed_at = case when p_reviewed then now() else null end
   where user_id = v_uid
     and question_id = p_question_id
     and attempt_id = p_attempt_id;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'mistake not found';
  end if;
  return jsonb_build_object('ok', true, 'question_id', p_question_id, 'reviewed', p_reviewed);
end;
$$;

-- ============================================================================
-- 4. Test generation: gated selection + real attempts row (JSONB question_ids)
-- ============================================================================

create or replace function public.generate_test(
  p_test_type text default 'chapter',
  p_subjects text[] default null,
  p_topics text[] default null,
  p_difficulties int[] default null,
  p_question_count int default 30,
  p_time_limit_minutes int default 60,
  p_use_weak_topics boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_mode test_mode;
  v_time_seconds int;
  v_limit_min int := coalesce(p_time_limit_minutes, 60);
  v_count int := coalesce(p_question_count, 30);
  v_weak text[];
  v_ids text[];
  v_attempt_id uuid;
  v_max numeric;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;

  -- Map the client-facing test_type onto the real test_mode enum.
  if btrim(lower(coalesce(p_test_type, ''))) in ('full_mock', 'grand_mock', 'sectional', 'chapter') then
    v_mode := btrim(lower(p_test_type))::test_mode;
  elsif btrim(lower(p_test_type)) = 'topic' then
    v_mode := 'chapter'::test_mode;     -- topic test = chapter-mode length budget
  elsif btrim(lower(p_test_type)) = 'weak_topics' then
    v_mode := 'sectional'::test_mode;
  else
    raise exception 'invalid test_type (full_mock|grand_mock|sectional|chapter|topic|weak_topics)';
  end if;

  -- Limits mirror 0007 validate_test_config; 200-question / 240-min ceilings.
  if v_count < 5 or v_count > 200 then raise exception 'question_count must be between 5 and 200'; end if;
  if v_limit_min < 10 or v_limit_min > 240 then raise exception 'time_limit_minutes must be between 10 and 240'; end if;
  v_time_seconds := v_limit_min * 60;
  if p_subjects is not null and array_length(p_subjects, 1) is null then
    raise exception 'subjects must not be an empty array';
  end if;
  if p_topics is not null and array_length(p_topics, 1) is null then
    raise exception 'topics must not be an empty array';
  end if;
  if p_difficulties is not null and array_length(p_difficulties, 1) is null then
    raise exception 'difficulties must not be an empty array';
  end if;

  -- Weak topics come from 0006 topic_mastery (never recomputed off answer keys).
  if p_use_weak_topics then
    select coalesce(array_agg(t.topic_slug), '{}')
      into v_weak
      from (
        select tm.topic_slug
        from public.topic_mastery tm
        where tm.user_id = v_uid
          and tm.total_questions >= 5
          and coalesce(tm.accuracy, 0) < 0.7
        order by tm.mastery_score asc
        limit 10
      ) t;
    if coalesce(array_length(v_weak, 1), 0) = 0 then
      raise exception 'no weak topics found (need at least 5 questions of history)';
    end if;
  end if;

  -- Selection uses ONLY the student-usable gate: in_bank + approved + both licences
  -- cleared + verified key. Staged, unverified, or unlicensed rows are never selected.
  select array_agg(t.question_id) into v_ids from (
    select q.question_id
    from public.questions q
    join public.sources s on s.source_id = q.source_id
    where q.bank_status = 'in_bank'
      and q.review_status = 'approved'
      and q.licence_status = 'cleared'
      and s.licence_status = 'cleared'
      and q.answer_verified
      and q.answer is not null
      and q.answer in ('A','B','C','D')
      and jsonb_typeof(q.options) = 'array'
      and jsonb_array_length(q.options) = 4
      and (p_subjects is null or q.subject = any(p_subjects))
      and ((p_topics is null and v_weak is null) or q.topic_slug = any(coalesce(p_topics, v_weak)))
      and (p_difficulties is null or q.difficulty = any(p_difficulties))
    order by random()
    limit v_count
  ) t;

  if v_ids is null or array_length(v_ids, 1) = 0 then
    raise exception 'no verified questions available';
  end if;

  insert into public.attempts(user_id, test_id, mode, subject, question_ids, time_limit_seconds)
  values (
    v_uid,
    gen_random_uuid()::text,
    v_mode,
    case when array_length(p_subjects, 1) = 1 then p_subjects[1] else null end,
    to_jsonb(v_ids),
    v_time_seconds
  )
  returning attempt_id into v_attempt_id;

  select coalesce(sum(q.marks), 0) into v_max
  from public.questions q
  where q.question_id in (select jsonb_array_elements_text(to_jsonb(v_ids)));

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'question_ids', to_jsonb(v_ids),
    'question_count', array_length(v_ids, 1),
    'mode', v_mode,
    'time_limit_minutes', v_limit_min,
    'subjects', coalesce(to_jsonb(p_subjects), 'null'::jsonb),
    'topics', coalesce(to_jsonb(coalesce(p_topics, v_weak)), 'null'::jsonb),
    'max_score', v_max
  );
end;
$$;

-- ============================================================================
-- 5. Privileges: deny-by-default, then EXECUTE for authenticated only.
-- ============================================================================

revoke all on function public.get_analytics_summary() from public, anon;
revoke all on function public.get_recommendations() from public, anon;
revoke all on function public.get_mistakes(boolean, int) from public, anon;
revoke all on function public.mark_mistake_reviewed(text, uuid, boolean) from public, anon;
revoke all on function public.generate_test(text, text[], text[], int[], int, int, boolean) from public, anon;

grant execute on function public.get_analytics_summary() to authenticated;
grant execute on function public.get_recommendations() to authenticated;
grant execute on function public.get_mistakes(boolean, int) to authenticated;
grant execute on function public.mark_mistake_reviewed(text, uuid, boolean) to authenticated;
grant execute on function public.generate_test(text, text[], text[], int[], int, int, boolean) to authenticated;