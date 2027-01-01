-- Stage 2: Student analytics, mastery tracking, and recommendation engine
-- Tracks performance per topic/difficulty, computes mastery, generates recommendations

-- ============================================================================
-- 0. Portable "is this the service role?" helper.
-- Supabase defines auth.role(), but plain Postgres (and supabase/tests/shim.sql)
-- does not, so a migration that calls it directly cannot be applied or tested locally.
-- This helper works in both: service_role has BYPASSRLS in the shim and is the
-- privileged role on Supabase, so current_user is the reliable signal.
-- ============================================================================
create or replace function public.is_service_role()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(pg_has_role(current_user, 'service_role', 'MEMBER'), false);
$$;

-- ============================================================================
-- Topic mastery: per-student, per-topic performance tracking
-- ============================================================================

create table public.topic_mastery(
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_slug text not null, -- e.g. 'kinematics', 'thermodynamics'
  subject text not null, -- 'Physics', 'Chemistry', 'Mathematics', 'Biology'

  -- Attempt counts
  total_questions int not null default 0,
  correct_questions int not null default 0,
  incorrect_questions int not null default 0,
  skipped_questions int not null default 0,

  -- Performance metrics
  accuracy numeric(5,4), -- correct / (correct + incorrect), null if no answered
  avg_time_seconds numeric(7,2), -- average time per question

  -- Mastery score (0-1, computed)
  mastery_score numeric(4,3), -- 0=weak, 1=strong

  -- Difficulty breakdown (JSON: {"easy": {"total": 10, "correct": 8}, ...})
  difficulty_breakdown jsonb not null default '{}'::jsonb,

  -- Time tracking
  total_time_seconds numeric(8,2) not null default 0,

  -- Last activity
  last_attempt_at timestamptz,

  -- Timestamps
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (user_id, topic_slug)
);

create index topic_mastery_user_idx on public.topic_mastery(user_id, subject);
create index topic_mastery_mastery_idx on public.topic_mastery(user_id, mastery_score);

-- ============================================================================
-- Recommendation engine: generates and stores recommendations
-- ============================================================================

create table public.recommendations(
  recommendation_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,

  -- Recommendation type
  rec_type text not null, -- 'practice', 'revision', 'chapter_test', 'weak_topic'

  -- What's being recommended
  topic_slug text, -- null if general
  subject text, -- null if cross-subject
  difficulty smallint, -- null if mixed

  -- Why this recommendation (explanation for student)
  reason text not null, -- e.g. "You scored 62% on Thermodynamics. Practice more to improve."

  -- Priority (higher = more urgent)
  priority int not null default 5, -- 1-10

  -- Question IDs to practice (JSON array)
  question_ids jsonb,

  -- Metadata
  generated_at timestamptz not null default now(),
  expires_at timestamptz, -- recommendations expire after some time
  acted_on boolean not null default false, -- student started/finished the recommended practice

  -- Sample size / confidence
  sample_size int not null default 0, -- how many attempts informed this
  confidence text not null default 'low' -- 'low', 'medium', 'high'
);

create index recommendations_user_idx on public.recommendations(user_id, generated_at desc);
create index recommendations_type_idx on public.recommendations(rec_type, priority desc);

-- ============================================================================
-- Mistake notebook: track incorrect answers for revision
-- ============================================================================

create table public.mistake_notebook(
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id text not null references public.questions(question_id) on delete cascade,
  attempt_id uuid not null references public.attempts(attempt_id) on delete cascade,

  -- When and why it was wrong
  answered_at timestamptz not null default now(),
  student_response text,
  correct_answer text,
  time_spent_seconds numeric(7,2),

  -- Review status
  reviewed boolean not null default false,
  reviewed_at timestamptz,
  now_correct boolean, -- did they get it right on retry?

  -- Spaced repetition
  next_review_at timestamptz, -- when to review again
  review_count int not null default 0,

  created_at timestamptz not null default now(),

  primary key (user_id, question_id, attempt_id)
);

create index mistake_notebook_user_idx on public.mistake_notebook(user_id, answered_at desc);
create index mistake_notebook_review_idx on public.mistake_notebook(user_id, next_review_at)
  where reviewed = false;

-- ============================================================================
-- Study plan: long-term goals and progress tracking
-- ============================================================================

create table public.study_plans(
  plan_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,

  -- Plan metadata
  plan_name text not null, -- e.g. "MHT-CET 2027 Preparation"
  target_date date, -- when the student wants to be ready

  -- Weekly targets (JSON: {"week_1": {"questions": 500, "topics": ["kinematics"]}, ...})
  weekly_targets jsonb not null default '{}'::jsonb,

  -- Progress
  total_questions_target int,
  total_questions_completed int not null default 0,
  total_hours_target numeric(5,1),
  total_hours_completed numeric(6,2) not null default 0,

  -- Status
  status text not null default 'active', -- 'active', 'paused', 'completed', 'abandoned'

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index study_plans_user_idx on public.study_plans(user_id, status);

-- ============================================================================
-- RLS policies for analytics tables
-- ============================================================================

-- topic_mastery: students see only their own
alter table public.topic_mastery enable row level security;
create policy "topic_mastery_own"
  on public.topic_mastery for select to authenticated
  using (user_id = auth.uid());
create policy "topic_mastery_system_write"
  on public.topic_mastery for insert to service_role
  with check (true);
create policy "topic_mastery_system_update"
  on public.topic_mastery for update to service_role
  using (true);

-- recommendations: students see only their own
alter table public.recommendations enable row level security;
create policy "recommendations_own_select"
  on public.recommendations for select to authenticated
  using (user_id = auth.uid());
create policy "recommendations_system_write"
  on public.recommendations for insert to service_role
  with check (true);
create policy "recommendations_own_update"
  on public.recommendations for update to authenticated
  using (user_id = auth.uid());

-- mistake_notebook: students see only their own
alter table public.mistake_notebook enable row level security;
create policy "mistake_notebook_own"
  on public.mistake_notebook for select to authenticated
  using (user_id = auth.uid());
create policy "mistake_notebook_system_write"
  on public.mistake_notebook for insert to service_role
  with check (true);
create policy "mistake_notebook_own_update"
  on public.mistake_notebook for update to authenticated
  using (user_id = auth.uid());

-- study_plans: students see only their own
alter table public.study_plans enable row level security;
create policy "study_plans_own"
  on public.study_plans for select to authenticated
  using (user_id = auth.uid());
create policy "study_plans_own_insert"
  on public.study_plans for insert to authenticated
  with check (user_id = auth.uid());
create policy "study_plans_own_update"
  on public.study_plans for update to authenticated
  using (user_id = auth.uid());

-- ============================================================================
-- RPC: student_dashboard returns comprehensive analytics for one student
-- ============================================================================

create or replace function public.student_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_result jsonb;
begin
  if v_user_id is null then
    return jsonb_build_object('error', 'not_authenticated');
  end if;

  select jsonb_build_object(
    'user_id', v_user_id,

    -- Overall stats
    'total_attempts', (
      select count(*) from public.attempts
      where user_id = v_user_id and status = 'submitted'
    ),
    'total_questions', (
      select coalesce(sum(jsonb_array_length(question_ids)), 0)
      from public.attempts
      where user_id = v_user_id and status = 'submitted'
    ),
    'total_score', (
      select coalesce(sum(score), 0)
      from public.attempts
      where user_id = v_user_id and status = 'submitted'
    ),
    'total_time_seconds', (
      select coalesce(sum(time_seconds), 0)
      from public.attempt_answers aa
      join public.attempts a on a.attempt_id = aa.attempt_id
      where a.user_id = v_user_id and a.status = 'submitted'
    ),

    -- Topic mastery (top 10 weak topics)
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
      where tm.user_id = v_user_id and tm.total_questions >= 5
      limit 10
    ),

    -- Recent recommendations (top 5 by priority)
    'recommendations', (
      select coalesce(
        jsonb_agg(jsonb_build_object(
          'rec_type', r.rec_type,
          'topic_slug', r.topic_slug,
          'subject', r.subject,
          'reason', r.reason,
          'priority', r.priority,
          'generated_at', r.generated_at
        ) order by r.priority desc, r.generated_at desc),
        '[]'::jsonb
      )
      from (
        select * from public.recommendations
        where user_id = v_user_id
          and (expires_at is null or expires_at > now())
        order by priority desc, generated_at desc
        limit 5
      ) r
    ),

    -- Mistakes awaiting review (count)
    'mistakes_awaiting_review', (
      select count(*) from public.mistake_notebook
      where user_id = v_user_id and reviewed = false
    ),

    -- Active study plan (if any)
    'active_study_plan', (
      select to_jsonb(sp) from public.study_plans sp
      where sp.user_id = v_user_id and sp.status = 'active'
      limit 1
    )
  ) into v_result;

  return v_result;
end;
$$;

-- ============================================================================
-- RPC: generate_recommendations — called by background worker or trigger
-- (This is a placeholder; actual logic will be in the server-side engine)
-- ============================================================================

create or replace function public.generate_recommendations(p_user_id uuid)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count int := 0;
begin
  -- Only the service role may call this.
  if not public.is_service_role() then
    raise exception 'Only service role can generate recommendations';
  end if;

  -- Placeholder: actual implementation will analyze topic_mastery
  -- and insert recommendations. For now, just return 0.

  return v_count;
end;
$$;

-- ============================================================================
-- Grants
-- ============================================================================

grant execute on function public.student_dashboard to authenticated;
grant execute on function public.generate_recommendations to service_role;

grant select, update on public.recommendations to authenticated;
grant select, update on public.mistake_notebook to authenticated;
grant select, insert, update on public.study_plans to authenticated;

-- topic_mastery is system-write only (authenticated cannot write directly)
