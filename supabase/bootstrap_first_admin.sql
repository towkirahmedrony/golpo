-- Golpo — bootstrap the first staff account
--
-- Run this in the Supabase SQL Editor (it runs as the project's `postgres` role)
-- after the person has signed up through the app once. It is the only supported
-- way to create the first admin: `staff_members` has no insert or update policy
-- and no grant to `authenticated`, so a browser cannot make anyone staff.
--
-- Steps
--   1. Put the address of the intended admin in `v_email` below.
--   2. Run the whole file. It raises when the account is missing or has not
--      confirmed its address, so a typo cannot quietly create a ghost admin.
--   3. Read the roster printed at the end, then sign in as that account:
--      Golpo sends a staff account to /inbox.
--
-- To add more staff later, run the same block again with another address and
-- `v_role` set to 'moderator'. A role change is the same call: the insert
-- updates an existing row.

do $$
declare
  v_email text := 'owner@example.com';  -- the account to promote
  v_role text := 'admin';               -- 'admin' or 'moderator'
  v_user_id uuid;
begin
  if v_role not in ('admin', 'moderator') then
    raise exception 'unsupported role: %', v_role using errcode = '22023';
  end if;

  select u.id into v_user_id
    from auth.users u
   where lower(u.email) = lower(btrim(v_email))
     and u.deleted_at is null
     and u.email_confirmed_at is not null;

  if v_user_id is null then
    raise exception
      'no confirmed account for %; sign up in the app first', v_email
      using errcode = 'P0002';
  end if;

  insert into public.staff_members (user_id, role)
  values (v_user_id, v_role)
  on conflict (user_id) do update set role = excluded.role;

  raise notice 'granted % to % (%)', v_role, v_email, v_user_id;
end $$;

-- The staff roster. Exactly one of these rows is the admin who signs in first.
select
  p.display_name,
  p.id as user_id,
  sm.role,
  sm.created_at
from public.staff_members sm
join public.profiles p on p.id = sm.user_id
order by sm.created_at;
