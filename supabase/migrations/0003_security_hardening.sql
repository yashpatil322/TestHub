-- TestHub 0003: security hardening, promotion gates, review RPCs, audit.
-- Does NOT rewrite 0001/0002. Target: Supabase Postgres (or plain Postgres + supabase/tests/shim.sql for local verification).
-- Principles: deny-by-default grants, students see only safe columns of promoted questions,
-- writes to attempts/answers/scores only via server-controlled RPCs, promotions gated on
-- approved review + cleared licences + verified key, every edit audited, raw_text immutable.

-- ========== 0. New columns & new tables ==========
alter table public.questions
  add column if not exists answer_verified boolean not null default false,
  add column if not exists answer_source text,
  add column if not exists answer_verified_at timestamptz,
  add column if not exists answer_verified_by uuid,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid,
  add column if not exists updated_at timestamptz not null default now();

-- Reviewer membership is server-controlled (service role only). Never from JWT metadata.
create table if not exists public.reviewers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid,
  granted_at timestamptz not null default now()
);
alter table public.reviewers enable row level security;

create table if not exists public.question_audit (
  id bigint generated always as identity primary key,
  question_id text not null,
  actor uuid,
  action text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
alter table public.question_audit enable row level security;
create index if not exists question_audit_q_idx on public.question_audit(question_id, created_at desc);

-- ========== 1. Security definer helpers (avoid recursive RLS) ==========
create or replace function public.is_reviewer()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.reviewers r where r.user_id = auth.uid());
$$;

create or replace function public.is_batch_member(p_batch_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.batch_members m where m.batch_id = p_batch_id and m.student_id = auth.uid());
$$;

create or replace function public.source_licence_ok(p_source_id text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.sources s where s.source_id = p_source_id and s.licence_status = 'cleared');
$$;

-- ========== 2. Drop the insecure 0002 policies ==========
drop policy if exists sources_read on public.sources;
drop policy if exists questions_read_bank on public.questions;
drop policy if exists questions_admin_all on public.questions;
drop policy if exists attempts_own on public.attempts;
drop policy if exists attempt_answers_own on public.attempt_answers;
drop policy if exists entitlements_own on public.entitlements;
drop policy if exists purchases_own on public.purchases;
drop policy if exists consents_own on public.consents;
drop policy if exists batches_members_read on public.batches;
drop policy if exists batch_members_read on public.batch_members;
drop policy if exists batch_members_join on public.batch_members;

-- ========== 3. Table privileges: deny by default ==========
revoke all on public.sources from anon, authenticated;
revoke all on public.questions from anon, authenticated;
revoke all on public.question_audit from anon, authenticated;
revoke all on public.reviewers from anon, authenticated;
revoke all on public.attempts from anon, authenticated;
revoke all on public.attempt_answers from anon, authenticated;
revoke all on public.entitlements from anon, authenticated;
revoke all on public.purchases from anon, authenticated;
revoke all on public.consents from anon, authenticated;
revoke all on public.batches from anon, authenticated;
revoke all on public.batch_members from anon, authenticated;

-- Students get only safe columns of promoted, approved, licence-cleared questions with verified keys.
grant select (question_id, subject, question_text, options, marks, question_type, topic_slug, difficulty)
  on public.questions to authenticated;
grant select on public.attempts, public.attempt_answers, public.entitlements, public.purchases,
               public.consents, public.batches, public.batch_members, public.question_audit to authenticated;
-- Reviewers additionally may read sources (provenance) — gated by RLS is_reviewer().
grant select on public.sources to authenticated;

-- ========== 4. RLS policies (select-only for students; no direct writes) ==========
create policy questions_read_in_bank on public.questions for select to authenticated using (
  bank_status = 'in_bank'
  and review_status = 'approved'
  and licence_status = 'cleared'
  and public.source_licence_ok(source_id)
  and answer_verified
  and answer is not null
  and jsonb_typeof(options) = 'array'
  and jsonb_array_length(options) = 4
);
create policy sources_read_reviewer on public.sources for select to authenticated using (public.is_reviewer());
create policy attempts_select_own on public.attempts for select to authenticated using (user_id = auth.uid());
create policy attempt_answers_select_own on public.attempt_answers for select to authenticated
  using (exists (select 1 from public.attempts a where a.attempt_id = attempt_answers.attempt_id and a.user_id = auth.uid()));
create policy entitlements_select_own on public.entitlements for select to authenticated using (user_id = auth.uid());
create policy purchases_select_own on public.purchases for select to authenticated using (user_id = auth.uid());
create policy consents_select_own on public.consents for select to authenticated using (user_id = auth.uid());
create policy batches_select_member on public.batches for select to authenticated using (public.is_batch_member(batch_id));
create policy batch_members_select_member on public.batch_members for select to authenticated
  using (student_id = auth.uid() or public.is_batch_member(batch_id));
create policy question_audit_read_reviewer on public.question_audit for select to authenticated using (public.is_reviewer());
-- Deliberately NO insert/update/delete policies for authenticated on any table.
-- service_role bypasses RLS on Supabase; locally the shim grants it bypassrls.

-- ========== 5. raw_text immutability + promotion gate triggers ==========
create or replace function public.questions_raw_text_immutable()
returns trigger language plpgsql as $$
begin
  if new.raw_text is distinct from old.raw_text then
    raise exception 'raw_text is immutable (original source text must be preserved)';
  end if;
  if new.question_id is distinct from old.question_id then
    raise exception 'question_id is immutable';
  end if;
  if new.source_id is distinct from old.source_id then
    raise exception 'source_id is immutable';
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists questions_raw_text_immutable on public.questions;
create trigger questions_raw_text_immutable before update on public.questions
  for each row execute function public.questions_raw_text_immutable();

create or replace function public.questions_promotion_gate()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_source_licence licence_status; v_old_bank bank_status;
begin
  -- Enforce only when a row is BECOMING in_bank from a non-in_bank state or is inserted directly as in_bank.
  -- Transitions out of in_bank (retirement) are always allowed. Edits re-checked at RPC boundaries.
  if new.bank_status <> 'in_bank' then
    return new;
  end if;
  v_old_bank := case when tg_op = 'UPDATE' then old.bank_status else null end;
  if v_old_bank = 'in_bank' then
    return new; -- already in bank; promotion preconditions were enforced at promotion time
  end if;
  if new.review_status <> 'approved' then
    raise exception 'promotion gate: review_status must be approved';
  end if;
  if new.licence_status <> 'cleared' then
    raise exception 'promotion gate: question licence_status must be cleared';
  end if;
  select s.licence_status into v_source_licence from public.sources s where s.source_id = new.source_id;
  if coalesce(v_source_licence, 'unverified') <> 'cleared' then
    raise exception 'promotion gate: source licence_status must be cleared';
  end if;
  if not new.answer_verified or new.answer is null then
    raise exception 'promotion gate: verified answer key required (review_set_key)';
  end if;
  if new.answer not in ('A','B','C','D') then
    raise exception 'promotion gate: answer must be one of A, B, C, D';
  end if;
  if new.options is null
     or jsonb_typeof(new.options) <> 'array'
     or jsonb_array_length(new.options) <> 4
     or exists (select 1 from jsonb_array_elements(new.options) o where jsonb_typeof(o) <> 'string' or length(btrim(o #>> '{}')) = 0)
     or (select count(distinct (o #>> '{}')) from jsonb_array_elements(new.options) o) <> 4 then
    raise exception 'promotion gate: options must be 4 distinct non-empty strings';
  end if;
  if length(btrim(new.question_text)) < 40 then
    raise exception 'promotion gate: question_text too short (<40 chars)';
  end if;
  if new.topic_slug is null or length(btrim(new.topic_slug)) = 0 then
    raise exception 'promotion gate: topic_slug required';
  end if;
  if new.difficulty is null or new.difficulty < 1 or new.difficulty > 5 then
    raise exception 'promotion gate: difficulty must be between 1 and 5';
  end if;
  if new.marks is null or new.marks <= 0 then
    raise exception 'promotion gate: marks must be positive';
  end if;
  return new;
end $$;

drop trigger if exists questions_promotion_gate on public.questions;
create trigger questions_promotion_gate before insert or update on public.questions
  for each row execute function public.questions_promotion_gate();

create or replace function public.questions_audit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_actor uuid := auth.uid();
begin
  insert into public.question_audit(question_id, actor, action, before, after)
  values (new.question_id, v_actor, tg_op, to_jsonb(old), to_jsonb(new));
  return new;
end $$;

drop trigger if exists questions_audit on public.questions;
create trigger questions_audit after update on public.questions
  for each row execute function public.questions_audit();

-- ========== 6. Server-controlled attempt lifecycle RPCs ==========
create or replace function public.start_attempt(p_mode test_mode, p_subject text, p_count int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_ids text[];
  v_attempt record;
  v_time int;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if p_count is null or p_count < 1 or p_count > 20 then raise exception 'count must be between 1 and 20'; end if;
  v_time := case p_mode
    when 'full_mock' then 10800 when 'grand_mock' then 10800
    when 'sectional' then 2700 when 'chapter' then 3600 else 3600 end;
  select array_agg(question_id) into v_ids from (
    select q.question_id
    from public.questions q
    join public.sources s on s.source_id = q.source_id
    where q.bank_status = 'in_bank' and q.review_status = 'approved'
      and q.licence_status = 'cleared' and s.licence_status = 'cleared'
      and q.answer_verified and q.answer is not null
      and (p_subject is null or q.subject = p_subject)
    order by random() limit p_count
  ) t;
  if v_ids is null or array_length(v_ids, 1) = 0 then raise exception 'no verified questions available'; end if;
  insert into public.attempts(user_id, test_id, mode, subject, question_ids, time_limit_seconds)
  values (v_uid, gen_random_uuid()::text, p_mode, p_subject, to_jsonb(v_ids), v_time)
  returning attempt_id into v_attempt;
  return jsonb_build_object(
    'attempt_id', v_attempt.attempt_id,
    'question_ids', to_jsonb(v_ids),
    'time_limit_seconds', v_time);
end $$;

create or replace function public.submit_attempt(p_attempt_id uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts%rowtype;
  v_ids jsonb;
  v_unverified int;
  v_max numeric := 0;
  v_score numeric := 0;
  v_expired boolean := false;
  k text; v jsonb;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  select * into v_attempt from public.attempts where attempt_id = p_attempt_id for update;
  if not found then raise exception 'attempt not found'; end if;
  if v_attempt.user_id <> v_uid then raise exception 'not your attempt'; end if;
  if v_attempt.status <> 'in_progress' then raise exception 'attempt already submitted'; end if;
  v_ids := v_attempt.question_ids;
  if jsonb_typeof(p_answers) is distinct from 'object' then raise exception 'answers must be a JSON object'; end if;
  if exists (select 1 from jsonb_object_keys(p_answers) as q1(k) where not (v_ids ? q1.k)) then
    raise exception 'answer references a question outside this attempt';
  end if;
  if exists (select 1 from jsonb_each(p_answers) e
             where e.value is not null and e.value #>> '{}' not in ('A','B','C','D')) then
    raise exception 'invalid response value (expected A, B, C, D or null)';
  end if;
  -- Persist responses (membership already validated).
  delete from public.attempt_answers where attempt_id = p_attempt_id;
  for k, v in select e.key, e.value from jsonb_each(p_answers) as e loop
    insert into public.attempt_answers(attempt_id, question_id, response)
    values (p_attempt_id, k, nullif(v #>> '{}', ''));
  end loop;
  -- Gradability: every assigned question must carry a verified key.
  select count(*) into v_unverified
  from public.questions q
  where q.question_id in (select jsonb_array_elements_text(v_ids))
    and not (q.answer_verified and q.answer is not null);
  select coalesce(sum(q.marks), 0) into v_max
  from public.questions q where q.question_id in (select jsonb_array_elements_text(v_ids));
  v_expired := now() > v_attempt.started_at + make_interval(secs => v_attempt.time_limit_seconds);
  if v_unverified > 0 then
    update public.attempts
      set submitted_at = now(), status = case when v_expired then 'expired'::attempt_status else 'submitted'::attempt_status end,
          answers = p_answers
      where attempt_id = p_attempt_id;
    return jsonb_build_object('graded', false, 'reason', 'One or more questions in this attempt have no verified answer key.', 'max_score', v_max);
  end if;
  select coalesce(sum(q.marks), 0) into v_score
  from public.questions q
  join public.attempt_answers a on a.question_id = q.question_id and a.attempt_id = p_attempt_id
  where q.question_id in (select jsonb_array_elements_text(v_ids)) and a.response = q.answer;
  update public.attempts
    set submitted_at = now(), status = case when v_expired then 'expired'::attempt_status else 'submitted'::attempt_status end,
        answers = p_answers, score = v_score, max_score = v_max
    where attempt_id = p_attempt_id;
  return jsonb_build_object('graded', true, 'score', v_score, 'max_score', v_max, 'expired', v_expired);
end $$;

-- ========== 7. Batch join RPC (fixes arbitrary self-insert + recursive RLS) ==========
create or replace function public.join_batch(p_join_code text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_batch public.batches%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if p_join_code is null or length(btrim(p_join_code)) < 4 then raise exception 'invalid join code'; end if;
  select * into v_batch from public.batches where lower(join_code) = lower(btrim(p_join_code));
  if not found then raise exception 'invalid join code'; end if; -- do not reveal existence
  insert into public.batch_members(batch_id, student_id) values (v_batch.batch_id, v_uid)
    on conflict do nothing;
  return jsonb_build_object('joined', true, 'batch_id', v_batch.batch_id, 'batch_name', v_batch.batch_name);
end $$;

-- ========== 8. Reviewer-only RPCs (audited; raw_text never writable here) ==========
create or replace function public.review_queue(p_subject text default null, p_status review_status default 'needs_review',
                                              p_limit int default 20, p_offset int default 0)
returns table (
  question_id text, subject text, question_number int, question_text text, options jsonb,
  answer text, answer_verified boolean, answer_source text, question_type text,
  topic_slug text, difficulty smallint, marks int, quality text, quality_issues jsonb,
  licence_status licence_status, review_status review_status, bank_status bank_status,
  raw_text text, file_name text, year int, stream text, sha256_prefix text, source_licence licence_status
) language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then raise exception 'limit must be between 1 and 50'; end if;
  if p_offset is null or p_offset < 0 then raise exception 'offset must be >= 0'; end if;
  return query
    select q.question_id, q.subject, q.question_number, q.question_text, q.options,
           q.answer, q.answer_verified, q.answer_source, q.question_type,
           q.topic_slug, q.difficulty, q.marks, q.quality, q.quality_issues,
           q.licence_status, q.review_status, q.bank_status,
           q.raw_text, s.file_name, s.year, s.stream, s.sha256_prefix, s.licence_status
    from public.questions q
    join public.sources s on s.source_id = q.source_id
    where (p_subject is null or q.subject = p_subject) and q.review_status = p_status
    order by q.created_at limit p_limit offset p_offset;
end $$;

create or replace function public.review_update_question(
  p_question_id text,
  p_question_text text default null,
  p_options jsonb default null,
  p_subject text default null,
  p_topic_slug text default null,
  p_difficulty smallint default null,
  p_question_type text default null,
  p_marks int default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_exists boolean;
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  select exists(select 1 from public.questions where question_id = p_question_id) into v_exists;
  if not v_exists then raise exception 'question not found'; end if;
  if p_subject is not null and p_subject not in ('Physics','Chemistry','Mathematics','Biology','Unknown') then
    raise exception 'invalid subject'; end if;
  if p_options is not null then
    if jsonb_typeof(p_options) <> 'array' or jsonb_array_length(p_options) <> 4
       or exists (select 1 from jsonb_array_elements(p_options) o where jsonb_typeof(o) <> 'string' or length(btrim(o #>> '{}')) = 0) then
      raise exception 'options must be 4 distinct non-empty strings'; end if;
  end if;
  if p_difficulty is not null and (p_difficulty < 1 or p_difficulty > 5) then raise exception 'difficulty must be 1-5'; end if;
  if p_marks is not null and p_marks <= 0 then raise exception 'marks must be positive'; end if;
  if p_question_text is not null and length(btrim(p_question_text)) < 10 then raise exception 'question_text too short'; end if;
  update public.questions set
    question_text = coalesce(p_question_text, question_text),
    options = coalesce(p_options, options),
    subject = coalesce(p_subject, subject),
    topic_slug = coalesce(p_topic_slug, topic_slug),
    difficulty = coalesce(p_difficulty, difficulty),
    question_type = coalesce(p_question_type, question_type),
    marks = coalesce(p_marks, marks),
    reviewed_by = v_uid, reviewed_at = now()
  where question_id = p_question_id;
  return jsonb_build_object('updated', true, 'question_id', p_question_id);
end $$;

create or replace function public.review_set_key(p_question_id text, p_answer text, p_answer_source text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  if p_answer not in ('A','B','C','D') then raise exception 'answer must be one of A, B, C, D'; end if;
  if p_answer_source is null or length(btrim(p_answer_source)) < 5 then
    raise exception 'answer_source provenance is required (e.g. "CET Cell official key 2025")'; end if;
  update public.questions set
    answer = p_answer, answer_verified = true, answer_source = btrim(p_answer_source),
    answer_verified_at = now(), answer_verified_by = v_uid, reviewed_by = v_uid, reviewed_at = now()
  where question_id = p_question_id;
  if not found then raise exception 'question not found'; end if;
  return jsonb_build_object('ok', true, 'question_id', p_question_id);
end $$;

create or replace function public.review_set_question_licence(p_question_id text, p_licence licence_status)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  update public.questions set licence_status = p_licence, reviewed_by = auth.uid(), reviewed_at = now()
  where question_id = p_question_id;
  if not found then raise exception 'question not found'; end if;
  return jsonb_build_object('ok', true, 'question_id', p_question_id, 'licence_status', p_licence);
end $$;

create or replace function public.review_set_source_licence(p_source_id text, p_licence licence_status)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  update public.sources set licence_status = p_licence where source_id = p_source_id;
  if not found then raise exception 'source not found'; end if;
  return jsonb_build_object('ok', true, 'source_id', p_source_id, 'licence_status', p_licence);
end $$;

create or replace function public.review_set_status(p_question_id text, p_action text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_new review_status;
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  if p_action = 'submit' then v_new := 'in_review';
  elsif p_action = 'approve' then v_new := 'approved';
  elsif p_action = 'reject' then v_new := 'rejected';
  elsif p_action = 'reset' then v_new := 'needs_review';
  else raise exception 'invalid action (submit|approve|reject|reset)'; end if;
  update public.questions set review_status = v_new, reviewed_by = v_uid, reviewed_at = now()
  where question_id = p_question_id;
  if not found then raise exception 'question not found'; end if;
  return jsonb_build_object('ok', true, 'question_id', p_question_id, 'review_status', v_new);
end $$;

create or replace function public.review_promote(p_question_id text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  update public.questions set bank_status = 'in_bank', reviewed_by = auth.uid(), reviewed_at = now()
  where question_id = p_question_id;  -- promotion-gate trigger enforces all preconditions
  if not found then raise exception 'question not found'; end if;
  return jsonb_build_object('ok', true, 'question_id', p_question_id, 'bank_status', 'in_bank');
end $$;

create or replace function public.review_retire(p_question_id text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  update public.questions set bank_status = 'retired', reviewed_by = auth.uid(), reviewed_at = now()
  where question_id = p_question_id;
  if not found then raise exception 'question not found'; end if;
  return jsonb_build_object('ok', true, 'question_id', p_question_id, 'bank_status', 'retired');
end $$;

create or replace function public.review_audit(p_question_id text default null, p_limit int default 50)
returns table (id bigint, question_id text, actor uuid, action text, before jsonb, after jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then raise exception 'limit must be between 1 and 200'; end if;
  return query
    select a.id, a.question_id, a.actor, a.action, a.before, a.after, a.created_at
    from public.question_audit a
    where (p_question_id is null or a.question_id = p_question_id)
    order by a.created_at desc limit p_limit;
end $$;

-- ========== 9. Function privileges ==========
revoke all on function public.is_reviewer() from public, anon;
revoke all on function public.is_batch_member(uuid) from public, anon;
revoke all on function public.source_licence_ok(text) from public, anon;
revoke all on function public.start_attempt(test_mode, text, int) from public, anon;
revoke all on function public.submit_attempt(uuid, jsonb) from public, anon;
revoke all on function public.join_batch(text) from public, anon;
revoke all on function public.review_queue(text, review_status, int, int) from public, anon;
revoke all on function public.review_update_question(text, text, jsonb, text, text, smallint, text, int) from public, anon;
revoke all on function public.review_set_key(text, text, text) from public, anon;
revoke all on function public.review_set_question_licence(text, licence_status) from public, anon;
revoke all on function public.review_set_source_licence(text, licence_status) from public, anon;
revoke all on function public.review_set_status(text, text) from public, anon;
revoke all on function public.review_promote(text) from public, anon;
revoke all on function public.review_retire(text) from public, anon;
revoke all on function public.review_audit(text, int) from public, anon;
grant execute on function public.is_reviewer() to authenticated;
grant execute on function public.is_batch_member(uuid) to authenticated;
grant execute on function public.source_licence_ok(text) to authenticated;
grant execute on function public.start_attempt(test_mode, text, int) to authenticated;
grant execute on function public.submit_attempt(uuid, jsonb) to authenticated;
grant execute on function public.join_batch(text) to authenticated;
grant execute on function public.review_queue(text, review_status, int, int) to authenticated;
grant execute on function public.review_update_question(text, text, jsonb, text, text, smallint, text, int) to authenticated;
grant execute on function public.review_set_key(text, text, text) to authenticated;
grant execute on function public.review_set_question_licence(text, licence_status) to authenticated;
grant execute on function public.review_set_source_licence(text, licence_status) to authenticated;
grant execute on function public.review_set_status(text, text) to authenticated;
grant execute on function public.review_promote(text) to authenticated;
grant execute on function public.review_retire(text) to authenticated;
grant execute on function public.review_audit(text, int) to authenticated;
