-- ───────────────────────────────────────────────────────────────────────
-- Caregiver access
--
-- Run this once in the Supabase SQL editor. It is additive: every existing
-- owner policy (auth.uid() = user_id) stays exactly as it is, and these new
-- policies sit alongside them.
--
-- Model: a caregiver_links row grants one caregiver access to one patient.
-- Only a session authenticated AS THE PATIENT can create that row, so the
-- patient's password (entered once, never stored) is the consent mechanism.
-- ───────────────────────────────────────────────────────────────────────

-- ── Provenance ─────────────────────────────────────────────────────────
-- Who actually entered this row. Differs from user_id when a caregiver logs
-- something on the patient's behalf; the UI marks those with a diamond.
alter table sleep_logs add column if not exists created_by uuid references auth.users(id);
alter table diet_logs  add column if not exists created_by uuid references auth.users(id);

-- Everything that exists today was entered by the patient themselves.
update sleep_logs set created_by = user_id where created_by is null;
update diet_logs  set created_by = user_id where created_by is null;

-- ── Link table ─────────────────────────────────────────────────────────
create table if not exists caregiver_links (
  caregiver_id uuid not null references auth.users(id) on delete cascade,
  patient_id   uuid not null references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (caregiver_id, patient_id)
);

-- The patient's username as typed when the link was made. Denormalised on
-- purpose: the caregiver's patient list must render even when the patient's
-- profiles row is missing or unreadable.
alter table caregiver_links add column if not exists patient_username text;

-- Backfill any links made before this column existed. Reads auth.users rather
-- than only profiles, because a missing profiles row is exactly the case this
-- column exists to survive. The three sources, in order of authority: the
-- profile row, the username recorded in signup metadata, and the local part of
-- the synthetic login email — which IS the username, by construction
-- (see usernameToEmail in src/utils/auth.js).
update caregiver_links l
   set patient_username = coalesce(
         (select p.username from profiles p where p.id = l.patient_id),
         (select u.raw_user_meta_data->>'username' from auth.users u where u.id = l.patient_id),
         (select split_part(u.email, '@', 1) from auth.users u where u.id = l.patient_id))
 where l.patient_username is null;

alter table caregiver_links enable row level security;

drop policy if exists "read own links"    on caregiver_links;
drop policy if exists "patient grants"    on caregiver_links;
drop policy if exists "either can revoke" on caregiver_links;

create policy "read own links" on caregiver_links for select
  using (auth.uid() = caregiver_id or auth.uid() = patient_id);

-- The consent gate: only the patient can hand out access to themselves.
create policy "patient grants" on caregiver_links for insert
  with check (auth.uid() = patient_id);

-- Re-adding an existing patient refreshes the stored username (the link is
-- written while authenticated as the patient, so only they can change it).
drop policy if exists "patient refreshes own link" on caregiver_links;
create policy "patient refreshes own link" on caregiver_links for update
  using (auth.uid() = patient_id) with check (auth.uid() = patient_id);

create policy "either can revoke" on caregiver_links for delete
  using (auth.uid() = caregiver_id or auth.uid() = patient_id);

-- ── Access helper ──────────────────────────────────────────────────────
-- security definer so the policies below don't recurse back through
-- caregiver_links' own RLS.
create or replace function is_caregiver_of(patient uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from caregiver_links
    where caregiver_id = auth.uid() and patient_id = patient
  );
$$;

-- ── Caregiver policies on the data tables ──────────────────────────────
-- profiles: read a linked patient's username.
drop policy if exists "caregiver reads patient profile" on profiles;
create policy "caregiver reads patient profile" on profiles for select
  using (is_caregiver_of(id));

-- sleep_logs: full read/write.
drop policy if exists "caregiver reads patient sleep"   on sleep_logs;
drop policy if exists "caregiver adds patient sleep"    on sleep_logs;
drop policy if exists "caregiver edits patient sleep"   on sleep_logs;
drop policy if exists "caregiver deletes patient sleep" on sleep_logs;

create policy "caregiver reads patient sleep" on sleep_logs for select
  using (is_caregiver_of(user_id));
create policy "caregiver adds patient sleep" on sleep_logs for insert
  with check (is_caregiver_of(user_id));
create policy "caregiver edits patient sleep" on sleep_logs for update
  using (is_caregiver_of(user_id)) with check (is_caregiver_of(user_id));
create policy "caregiver deletes patient sleep" on sleep_logs for delete
  using (is_caregiver_of(user_id));

-- diet_logs: full read/write.
drop policy if exists "caregiver reads patient diet"   on diet_logs;
drop policy if exists "caregiver adds patient diet"    on diet_logs;
drop policy if exists "caregiver edits patient diet"   on diet_logs;
drop policy if exists "caregiver deletes patient diet" on diet_logs;

create policy "caregiver reads patient diet" on diet_logs for select
  using (is_caregiver_of(user_id));
create policy "caregiver adds patient diet" on diet_logs for insert
  with check (is_caregiver_of(user_id));
create policy "caregiver edits patient diet" on diet_logs for update
  using (is_caregiver_of(user_id)) with check (is_caregiver_of(user_id));
create policy "caregiver deletes patient diet" on diet_logs for delete
  using (is_caregiver_of(user_id));

-- memory_sessions: read only. Caregivers view the progress graph; they never
-- play the game, so there is no insert/update/delete policy for them.
drop policy if exists "caregiver reads patient sessions" on memory_sessions;
create policy "caregiver reads patient sessions" on memory_sessions for select
  using (is_caregiver_of(user_id));

-- ── Refresh the API schema cache ───────────────────────────────────────
-- PostgREST serves /rest/v1 from a cached copy of the schema. Without this it
-- can keep reporting "Could not find the 'patient_username' column of
-- 'caregiver_links' in the schema cache" after the column already exists.
notify pgrst, 'reload schema';
