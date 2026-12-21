-- ───────────────────────────────────────────────────────────────────────
-- Account deletion + synced memory-game progress
--
-- Run this once in the Supabase SQL editor. It is additive and safe to re-run.
-- ───────────────────────────────────────────────────────────────────────

-- ── Memory-game question progress ──────────────────────────────────────
-- One row per question a user has answered: whether they last got it right,
-- and the question itself, so AI-generated questions follow the user to a new
-- device. Mirrors the local SQLite bank in src/utils/questionBank.js.
create table if not exists question_progress (
  user_id      uuid        not null references auth.users(id) on delete cascade,
  question     text        not null,
  answer       jsonb       not null,
  category     text,
  attempts     integer     not null default 0,
  last_correct boolean,
  last_seen    timestamptz not null default now(),
  primary key (user_id, question)
);

alter table question_progress enable row level security;

drop policy if exists "own question progress" on question_progress;
create policy "own question progress" on question_progress for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ── Delete my account ──────────────────────────────────────────────────
-- Called from the app as supabase.rpc('delete_own_account'). Runs with the
-- function owner's rights so it can remove the auth user, but only ever acts
-- on the caller's own id.
create or replace function public.delete_own_account() returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  -- Entries this user logged for someone else (as a caregiver) stay with that
  -- person, just without the caregiver attribution.
  update sleep_logs set created_by = null where created_by = uid and user_id <> uid;
  update diet_logs  set created_by = null where created_by = uid and user_id <> uid;

  delete from question_progress where user_id = uid;
  delete from memory_sessions   where user_id = uid;
  delete from diet_logs         where user_id = uid;
  delete from sleep_logs        where user_id = uid;
  delete from caregiver_links   where caregiver_id = uid or patient_id = uid;
  delete from profiles          where id = uid;
  delete from auth.users        where id = uid;
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

-- ── Refresh the API schema cache ───────────────────────────────────────
notify pgrst, 'reload schema';
