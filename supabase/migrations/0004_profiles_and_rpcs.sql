-- TestHub 0004: profiles, public-signup guard, review summary RPC, bank-stats RPC.
-- Assumes Supabase Auth. Does NOT alter 0001-0003 semantics except tightening the
-- authenticated-only INSERT policy on consents (service-controlled RPCs own the rest).
-- Signup stays open at the Supabase Auth layer; nothing in these migrations gates signup.
-- The review queue + promotion gate are what gate content, not account creation.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  full_name text,
  avatar_url text,
  provider text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_provider text;
  v_avatar text;
begin
  v_provider := coalesce(new.raw_app_meta_data ->> 'provider', 'email');
  v_avatar := coalesce(v_meta ->> 'avatar_url', v_meta ->> 'picture');
  insert into public.profiles (user_id, display_name, full_name, avatar_url, provider)
  values (
    new.id,
    nullif(btrim(coalesce(v_meta ->> 'name', v_meta ->> 'full_name', v_meta ->> 'display_name', '')), ''),
    nullif(btrim(coalesce(v_meta ->> 'full_name', v_meta ->> 'name', '')), ''),
    nullif(btrim(coalesce(v_avatar, '')), ''),
    v_provider
  )
  on conflict (user_id) do update set
    display_name = coalesce(profiles.display_name, excluded.display_name),
    full_name = coalesce(profiles.full_name, excluded.full_name),
    avatar_url = coalesce(profiles.avatar_url, excluded.avatar_url),
    provider = excluded.provider,
    updated_at = now();
  return new;
end $$;

drop trigger if exists handle_new_user on auth.users;
create trigger handle_new_user
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill (no-op on a fresh project)
insert into public.profiles (user_id, display_name, full_name, avatar_url, provider)
select u.id,
       nullif(btrim(coalesce(u.raw_user_meta_data ->> 'name', u.raw_user_meta_data ->> 'full_name', '')), ''),
       nullif(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')), ''),
       nullif(btrim(coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture', '')), ''),
       coalesce(u.raw_app_meta_data ->> 'provider', 'email')
from auth.users u
on conflict (user_id) do nothing;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
-- 0003 denied update on every public table; the profiles_update_own policy below
-- needs the table-level UPDATE grant. Columns are limited to safe profile fields;
-- user_id and created_at stay server-controlled.
grant update (display_name, full_name, avatar_url, updated_at) on public.profiles to authenticated;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated
  using (user_id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
-- Deliberately NO insert policy: rows come only from handle_new_user.

-- Tighter consents insert (was "own row" without purpose whitelist).
drop policy if exists consents_own on public.consents;
drop policy if exists consents_insert_own on public.consents;
create policy consents_insert_own on public.consents for insert to authenticated
  with check (
    user_id = auth.uid()
    and purpose in ('counselling_callback', 'marketing', 'product_updates', 'analytics')
    and status = 'granted'
  );
drop policy if exists consents_select_own on public.consents;
create policy consents_select_own on public.consents for select to authenticated
  using (user_id = auth.uid());
-- 0003 revoked INSERT on consents (deny-by-default); restore it so the insert
-- policies above can actually apply. RLS still restricts which rows may be written.
grant insert on public.consents to authenticated;
grant update (status, withdrawn_at) on public.consents to authenticated;
drop policy if exists consents_update_withdraw_own on public.consents;
create policy consents_update_withdraw_own on public.consents for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and status = 'withdrawn');

-- Review summary + bank stats: reviewer-gated / public-safe RPCs (no table dumps).
-- Shape mirrors server/overlay.mjs reviewSummary(): { reviewed, approved, rejected,
-- promoted, keys_verified, audit_entries } — the same contract the UI consumes.
create or replace function public.review_summary()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if not public.is_reviewer() then raise exception 'not authorized'; end if;
  return jsonb_build_object(
    'reviewed',      (select count(*) from public.questions where reviewed_at is not null),
    'approved',      (select count(*) from public.questions where review_status = 'approved'),
    'rejected',      (select count(*) from public.questions where review_status = 'rejected'),
    'promoted',      (select count(*) from public.questions where bank_status = 'in_bank'),
    'keys_verified', (select count(*) from public.questions where answer_verified),
    'audit_entries', (select count(*) from public.question_audit)
  );
end $$;

-- Bank stats: aggregate counts only, safe to expose to logged-out visitors on the
-- landing page. No question text, no answers, no user data. Honest flags: reports
-- mixed once anything has been reviewed/cleared.
create or replace function public.bank_stats()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_total int;
  v_options_ok int;
  v_review text;
  v_licence text;
begin
  select count(*) into v_total from public.questions;
  select count(*) into v_options_ok
  from public.questions
  where jsonb_typeof(options) = 'array'
    and jsonb_array_length(options) = 4
    and not exists (
      select 1 from jsonb_array_elements(options) o
      where jsonb_typeof(o) <> 'string' or length(btrim(o #>> '{}')) = 0
    );
  select case
    when count(*) = 0 then 'empty'
    when count(*) filter (where review_status = 'approved') = count(*) then 'approved'
    when count(*) filter (where review_status = 'needs_review') = count(*) then 'needs_review'
    else 'mixed' end
    into v_review from public.questions;
  select case
    when count(*) = 0 then 'empty'
    when count(*) filter (where licence_status = 'cleared') = count(*) then 'cleared'
    when count(*) filter (where licence_status = 'unverified') = count(*) then 'unverified'
    else 'mixed' end
    into v_licence from public.questions;
  return jsonb_build_object(
    'papers', (select count(*) from public.sources),
    'questions', v_total,
    'optionCoverage', case when v_total = 0 then 0 else round(100.0 * v_options_ok / v_total, 1) end,
    'bySubject', coalesce((
      select jsonb_agg(jsonb_build_object('subject', subject, 'c', n) order by n desc, subject)
      from (select subject, count(*) as n from public.questions group by subject) s
    ), '[]'::jsonb),
    'byYear', coalesce((
      select jsonb_agg(jsonb_build_object('year', yr, 'c', n) order by yr asc nulls last)
      from (select s.year as yr, count(*) as n from public.questions q join public.sources s on s.source_id = q.source_id group by s.year) y
    ), '[]'::jsonb),
    'reviewStatus', v_review,
    'licenceStatus', v_licence
  );
end $$;

create or replace function public.student_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return jsonb_build_object('error', 'authentication_required'); end if;
  return jsonb_build_object(
    'attempts_total', (select count(*) from public.attempts where user_id = v_uid),
    'attempts_submitted', (select count(*) from public.attempts where user_id = v_uid and status in ('submitted','expired')),
    'attempts_in_progress', (select count(*) from public.attempts where user_id = v_uid and status = 'in_progress'),
    'best_score', (select max(score) from public.attempts where user_id = v_uid and score is not null),
    'max_score', (select max(max_score) from public.attempts where user_id = v_uid and max_score is not null),
    'recent_attempts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'attempt_id', a.attempt_id, 'mode', a.mode, 'subject', a.subject,
        'status', a.status, 'score', a.score, 'max_score', a.max_score,
        'submitted_at', a.submitted_at, 'started_at', a.started_at
      ) order by a.started_at desc)
      from (select * from public.attempts where user_id = v_uid order by started_at desc limit 5) a
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.review_summary() from public, anon;
revoke all on function public.bank_stats() from public;
revoke all on function public.student_dashboard() from public, anon;
grant execute on function public.review_summary() to authenticated;
-- Aggregate counts only; safe for logged-out landing-page visitors.
grant execute on function public.bank_stats() to anon, authenticated;
grant execute on function public.student_dashboard() to authenticated;
