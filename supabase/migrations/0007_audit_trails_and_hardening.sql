-- Stage 3: Audit trails, security hardening, and rate limiting
-- Extends question_audit to cover all critical operations

-- ============================================================================
-- Enhanced audit trail: track all critical operations
-- ============================================================================

create table public.operation_audit(
  id bigint generated always as identity primary key,

  -- Who did what
  actor uuid references auth.users(id),
  actor_role text, -- 'student', 'reviewer', 'admin', 'system'

  -- What operation
  operation_type text not null, -- 'question_review', 'source_licence_update', 'import_run', 'test_generation', 'recommendation_generated'
  operation_target text, -- question_id, source_id, attempt_id, etc.

  -- Details (JSON)
  details jsonb not null default '{}'::jsonb,

  -- When
  created_at timestamptz not null default now()
);

create index operation_audit_actor_idx on public.operation_audit(actor, created_at desc);
create index operation_audit_type_idx on public.operation_audit(operation_type, created_at desc);

alter table public.operation_audit enable row level security;
create policy "operation_audit_read_reviewer"
  on public.operation_audit for select to authenticated
  using (public.is_reviewer());

-- ============================================================================
-- Rate limiting: prevent abuse of API endpoints
-- ============================================================================

create table public.rate_limits(
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null, -- e.g. 'practice/start', 'test/generate'
  request_count int not null default 0,
  window_start timestamptz not null default now(),

  primary key (user_id, endpoint)
);

create index rate_limits_window_idx on public.rate_limits(window_start);

alter table public.rate_limits enable row level security;
-- No direct access; system-only

-- ============================================================================
-- Security: stricter RLS on attempts
-- ============================================================================

-- Drop old policy and recreate with more specific checks
drop policy if exists attempts_own on public.attempts;
drop policy if exists attempts_select_own on public.attempts;

create policy attempts_select_own on public.attempts for select to authenticated
  using (user_id = auth.uid());

create policy attempts_insert_own on public.attempts for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'in_progress'
    and time_limit_seconds > 0
    and time_limit_seconds <= 10800 -- max 3 hours
  );

create policy attempts_update_own on public.attempts for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and status in ('in_progress', 'submitted', 'expired')
  );

-- ============================================================================
-- Security: prevent question manipulation by students
-- ============================================================================

-- Ensure students cannot directly write to questions table
revoke insert, update, delete on public.questions from authenticated;

-- ============================================================================
-- Security: rate limit RPCs
-- ============================================================================

create or replace function public.check_rate_limit(
  p_user_id uuid,
  p_endpoint text,
  p_max_requests int,
  p_window_seconds int
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing record;
  v_now timestamptz := now();
  v_window_start timestamptz;
begin
  select * into v_existing
  from public.rate_limits
  where user_id = p_user_id and endpoint = p_endpoint;

  if not found then
    insert into public.rate_limits (user_id, endpoint, request_count, window_start)
    values (p_user_id, p_endpoint, 1, v_now);
    return true;
  end if;

  v_window_start := v_existing.window_start;

  -- Reset window if expired
  if v_window_start < (v_now - (p_window_seconds || ' seconds')::interval) then
    update public.rate_limits
    set request_count = 1, window_start = v_now
    where user_id = p_user_id and endpoint = p_endpoint;
    return true;
  end if;

  -- Check limit
  if v_existing.request_count >= p_max_requests then
    return false; -- rate limited
  end if;

  -- Increment
  update public.rate_limits
  set request_count = request_count + 1
  where user_id = p_user_id and endpoint = p_endpoint;

  return true;
end;
$$;

-- ============================================================================
-- Validation: ensure test generation has sane limits
-- ============================================================================

create or replace function public.validate_test_config(p_config jsonb)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_question_count int;
  v_time_limit int;
begin
  v_question_count := (p_config->>'question_count')::int;
  v_time_limit := (p_config->>'time_limit_minutes')::int;

  -- Reasonable limits
  if v_question_count < 5 or v_question_count > 200 then
    return false;
  end if;

  if v_time_limit < 10 or v_time_limit > 240 then
    return false;
  end if;

  return true;
end;
$$;

-- ============================================================================
-- Grants
-- ============================================================================

grant execute on function public.check_rate_limit to authenticated, service_role;
grant execute on function public.validate_test_config to authenticated, service_role;
