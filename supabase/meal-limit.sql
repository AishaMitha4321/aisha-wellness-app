-- Daily meal limit: at most 8 diet_logs per person per day
--
-- Run this once in the Supabase SQL editor. It is safe to re-run.
-- The app enforces the same limit (MAX_MEALS_PER_DAY in src/App.jsx); this
-- makes the database refuse extra meals even if someone bypasses the app.
-- To change the limit, edit the 8 below and in src/App.jsx.
-- ───────────────────────────────────────────────────────────────────────

create or replace function public.enforce_daily_meal_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- One save at a time per person + day, so two simultaneous saves can't
  -- both slip in as the 8th meal.
  perform pg_advisory_xact_lock(hashtext(new.user_id::text || ':' || new.date::text));

  if (select count(*) from diet_logs
        where user_id = new.user_id
          and date    = new.date
          and id is distinct from new.id) >= 8 then
    raise exception 'daily meal limit reached'
      using hint = 'At most 8 meals can be logged per day.';
  end if;
  return new;
end;
$$;

-- Checked on every new meal, and if an existing meal is moved to another
-- person or day.
drop trigger if exists daily_meal_limit on diet_logs;
create trigger daily_meal_limit
  before insert or update of user_id, date on diet_logs
  for each row execute function public.enforce_daily_meal_limit();
