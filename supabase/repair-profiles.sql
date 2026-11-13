-- ───────────────────────────────────────────────────────────────────────
-- Repair the profiles table
--
-- The app has been unable to read a username out of `profiles` for some time.
-- It surfaced twice: "(loading…)" on the patient's own profile screen (worked
-- around by reading the name off the session) and "(unknown)" in a caregiver's
-- patient list. Both have the same cause, and this file fixes it at the source.
--
-- Run section 0 FIRST. Its output decides whether section 3 should be run at
-- all. Sections 1 and 2 are idempotent and safe to re-run any time.
-- ───────────────────────────────────────────────────────────────────────

-- ── 0. Diagnostic ──────────────────────────────────────────────────────
-- Run these four and keep the output.
--   profile_rows vs auth_users  → are rows missing, or just unreadable?
--   the trigger list            → does a signup trigger already exist, and
--                                 under what name? (decides section 3)
--   the policy list             → is there a SELECT policy for the owner?
select count(*) as profile_rows from profiles;
select count(*) as auth_users   from auth.users;

select tgname, tgrelid::regclass as on_table
  from pg_trigger
 where not tgisinternal
   and tgrelid = 'auth.users'::regclass;

select polname, cmd, qual
  from pg_policies
 where tablename = 'profiles';

-- ── 1. Backfill the missing rows ───────────────────────────────────────
-- Same three sources, in the same order of authority, as the caregiver_links
-- backfill in caregiver.sql: signup metadata, then the local part of the
-- synthetic login email, which IS the username by construction.
insert into profiles (id, username)
select u.id,
       coalesce(
         u.raw_user_meta_data->>'username',
         split_part(u.email, '@', 1))
  from auth.users u
 where not exists (select 1 from profiles p where p.id = u.id)
on conflict (id) do nothing;

-- ── 2. Make sure a user can read their own profile ─────────────────────
drop policy if exists "read own profile" on profiles;
create policy "read own profile" on profiles for select
  using (auth.uid() = id);

-- ── 3. Signup trigger — ONLY IF SECTION 0 LISTED NO TRIGGER ────────────
--
-- ⚠️  STOP. If the diagnostic above listed a trigger on auth.users under any
--     name, SKIP this section. Adding a second trigger that also inserts into
--     profiles makes both fire on signup, and the resulting primary-key
--     conflict breaks account creation entirely.
--
-- The `on conflict do nothing` below means a duplicate trigger can't break
-- signup even if one is missed — but skipping is still the correct call.
--
-- After running this, create a brand-new account and confirm signup succeeds
-- and a profiles row appears.

-- create or replace function public.handle_new_user() returns trigger
-- language plpgsql security definer set search_path = public as $$
-- begin
--   insert into public.profiles (id, username)
--   values (
--     new.id,
--     coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))
--   )
--   on conflict (id) do nothing;
--   return new;
-- end;
-- $$;
--
-- drop trigger if exists on_auth_user_created on auth.users;
-- create trigger on_auth_user_created
--   after insert on auth.users
--   for each row execute function public.handle_new_user();

-- ── Refresh the API schema cache ───────────────────────────────────────
notify pgrst, 'reload schema';
