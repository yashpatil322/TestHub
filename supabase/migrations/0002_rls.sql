-- RLS draft 0002: enable + policies. Must be run and verified on live Supabase before launch.
-- Assumes Supabase Auth (auth.uid()).

alter table public.sources enable row level security;
alter table public.questions enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.entitlements enable row level security;
alter table public.purchases enable row level security;
alter table public.batches enable row level security;
alter table public.batch_members enable row level security;
alter table public.consents enable row level security;

create policy sources_read on public.sources for select to authenticated using (true);
create policy questions_read_bank on public.questions for select to authenticated using (bank_status = 'in_bank' and review_status = 'approved');
create policy questions_admin_all on public.questions for all to service_role using (true) with check (true);

create policy attempts_own on public.attempts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy attempt_answers_own on public.attempt_answers for all to authenticated using (exists (select 1 from public.attempts a where a.attempt_id = attempt_answers.attempt_id and a.user_id = auth.uid())) with check (exists (select 1 from public.attempts a where a.attempt_id = attempt_answers.attempt_id and a.user_id = auth.uid()));
create policy entitlements_own on public.entitlements for select to authenticated using (user_id = auth.uid());
create policy purchases_own on public.purchases for select to authenticated using (user_id = auth.uid());
create policy consents_own on public.consents for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy batches_members_read on public.batches for select to authenticated using (exists (select 1 from public.batch_members m where m.batch_id = batches.batch_id and m.student_id = auth.uid()));
create policy batch_members_read on public.batch_members for select to authenticated using (student_id = auth.uid() or exists (select 1 from public.batch_members me where me.batch_id = batch_members.batch_id and me.student_id = auth.uid()));
create policy batch_members_join on public.batch_members for insert to authenticated with check (student_id = auth.uid());
