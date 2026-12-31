-- Golpo — the Studio administration layer.
--
-- Adds the read models and the staff-management calls the /studio panel needs.
-- Nothing here duplicates the support model: every figure is counted from
-- conversations, messages, conversation_internal_notes, staff_members and
-- profiles exactly as they already are. There is no second role system and no
-- second conversation table.
--
-- Security: every function is SECURITY DEFINER and checks is_staff() or
-- is_admin() itself, because the browser is never trusted. The grants at the
-- bottom give execute to authenticated only, so a signed-out caller reaches
-- nothing.

-- ---------------------------------------------------------------------------
-- Studio dashboard: one row of counts for the signed-in staff member
-- ---------------------------------------------------------------------------

create or replace function public.studio_overview()
returns table (
  total_conversations bigint,
  open_conversations bigint,
  pending_conversations bigint,
  resolved_conversations bigint,
  unassigned_conversations bigint,
  total_users bigint,
  staff_count bigint,
  total_messages bigint,
  user_messages bigint,
  staff_messages bigint,
  conversations_last_7_days bigint,
  messages_last_7_days bigint
)
language plpgsql
security definer
set search_path = ''
stable
as $$
begin
  if public.is_staff() is not true then
    raise exception 'not_staff' using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.conversations c),
    (select count(*) from public.conversations c where c.status = 'open'),
    (select count(*) from public.conversations c where c.status = 'pending'),
    (select count(*) from public.conversations c where c.status = 'resolved'),
    (select count(*) from public.conversations c where c.assigned_staff_id is null),
    (select count(*) from public.profiles p),
    (select count(*) from public.staff_members sm),
    (select count(*) from public.messages m where m.deleted_at is null),
    (select count(*) from public.messages m where m.deleted_at is null and m.sender_role = 'user'),
    (select count(*) from public.messages m where m.deleted_at is null and m.sender_role = 'staff'),
    (select count(*) from public.conversations c where c.created_at > now() - interval '7 days'),
    (select count(*) from public.messages m
      where m.deleted_at is null and m.created_at > now() - interval '7 days');
end;
$$;

-- ---------------------------------------------------------------------------
-- Analytics: how the team is answering
-- ---------------------------------------------------------------------------

-- A first response is the first staff message in a conversation, measured from
-- the first user message. Conversations with no staff reply yet are counted
-- separately, never averaged in as zero.
create or replace function public.studio_analytics()
returns table (
  conversations_last_30_days bigint,
  messages_last_30_days bigint,
  answered_conversations bigint,
  unanswered_conversations bigint,
  first_response_avg_seconds numeric,
  first_response_median_seconds numeric
)
language plpgsql
security definer
set search_path = ''
stable
as $$
begin
  -- is_admin() is NULL for someone who is not staff at all, and a plain
  -- `not NULL` never fires, so the test is written to fail closed.
  if public.is_admin() is not true then
    raise exception 'not_admin' using errcode = '42501';
  end if;

  return query
  with firsts as (
    select
      c.id,
      (select min(m.created_at) from public.messages m
        where m.conversation_id = c.id and m.deleted_at is null and m.sender_role = 'user') as first_user,
      (select min(m.created_at) from public.messages m
        where m.conversation_id = c.id and m.deleted_at is null and m.sender_role = 'staff') as first_staff
    from public.conversations c
  ),
  answered as (
    select extract(epoch from (f.first_staff - f.first_user))::numeric as seconds
    from firsts f
    where f.first_staff is not null and f.first_user is not null and f.first_staff >= f.first_user
  )
  select
    (select count(*) from public.conversations c where c.created_at > now() - interval '30 days'),
    (select count(*) from public.messages m
      where m.deleted_at is null and m.created_at > now() - interval '30 days'),
    (select count(*) from answered),
    (select count(*) from firsts f where f.first_staff is null),
    (select round(avg(a.seconds), 1) from answered a),
    (select round((percentile_cont(0.5) within group (order by a.seconds))::numeric, 1) from answered a);
end;
$$;

-- ---------------------------------------------------------------------------
-- Analytics: what each staff member has been doing
-- ---------------------------------------------------------------------------

create or replace function public.studio_staff_activity()
returns table (
  user_id uuid,
  display_name text,
  role text,
  messages_sent bigint,
  notes_written bigint,
  assigned_open bigint,
  last_message_at timestamptz
)
language plpgsql
security definer
set search_path = ''
stable
as $$
begin
  -- is_admin() is NULL for someone who is not staff at all, and a plain
  -- `not NULL` never fires, so the test is written to fail closed.
  if public.is_admin() is not true then
    raise exception 'not_admin' using errcode = '42501';
  end if;

  return query
  select
    sm.user_id,
    p.display_name,
    sm.role,
    (select count(*) from public.messages m
      where m.sender_id = sm.user_id and m.sender_role = 'staff' and m.deleted_at is null),
    (select count(*) from public.conversation_internal_notes n where n.author_id = sm.user_id),
    (select count(*) from public.conversations c
      where c.assigned_staff_id = sm.user_id and c.status <> 'resolved'),
    (select max(m.created_at) from public.messages m
      where m.sender_id = sm.user_id and m.sender_role = 'staff' and m.deleted_at is null)
  from public.staff_members sm
  join public.profiles p on p.id = sm.user_id
  order by sm.role, p.display_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users: every registered account, with the state of its conversation
-- ---------------------------------------------------------------------------

create or replace function public.studio_list_users(p_search text default null)
returns table (
  user_id uuid,
  display_name text,
  avatar_path text,
  created_at timestamptz,
  conversation_id uuid,
  status text,
  assigned_staff_name text,
  last_message_at timestamptz,
  message_count bigint
)
language plpgsql
security definer
set search_path = ''
stable
as $$
begin
  -- is_admin() is NULL for someone who is not staff at all, and a plain
  -- `not NULL` never fires, so the test is written to fail closed.
  if public.is_admin() is not true then
    raise exception 'not_admin' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    p.display_name,
    p.avatar_path,
    p.created_at,
    c.id,
    c.status,
    sp.display_name,
    c.last_message_at,
    (select count(*) from public.messages m
      where m.conversation_id = c.id and m.deleted_at is null)
  from public.profiles p
  left join public.conversations c on c.user_id = p.id
  left join public.profiles sp on sp.id = c.assigned_staff_id
  where p_search is null
     or btrim(p_search) = ''
     or p.display_name ilike '%' || btrim(p_search) || '%'
  order by c.last_message_at desc nulls last, p.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Team: the only place where staff membership changes outside the bootstrap
-- ---------------------------------------------------------------------------

create or replace function public.studio_add_staff(p_email text, p_role text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_email text := btrim(coalesce(p_email, ''));
begin
  -- is_admin() is NULL for someone who is not staff at all, and a plain
  -- `not NULL` never fires, so the test is written to fail closed.
  if public.is_admin() is not true then
    raise exception 'not_admin' using errcode = '42501';
  end if;

  if p_role is null or p_role not in ('admin', 'moderator') then
    raise exception 'unsupported_role' using errcode = '22023';
  end if;

  select u.id into v_id
  from auth.users u
  where lower(u.email) = lower(v_email)
    and u.deleted_at is null
    and u.email_confirmed_at is not null;

  if v_id is null then
    raise exception 'no_confirmed_account' using errcode = 'P0002';
  end if;

  insert into public.staff_members (user_id, role)
  values (v_id, p_role)
  on conflict (user_id) do update set role = excluded.role;

  return v_id;
end;
$$;

create or replace function public.studio_set_staff_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- is_admin() is NULL for someone who is not staff at all, and a plain
  -- `not NULL` never fires, so the test is written to fail closed.
  if public.is_admin() is not true then
    raise exception 'not_admin' using errcode = '42501';
  end if;

  if p_role is null or p_role not in ('admin', 'moderator') then
    raise exception 'unsupported_role' using errcode = '22023';
  end if;

  if not exists (select 1 from public.staff_members sm where sm.user_id = p_user_id) then
    raise exception 'not_a_staff_member' using errcode = 'P0002';
  end if;

  -- Never leave the project with nobody who can administer it.
  if p_role <> 'admin'
     and (select count(*) from public.staff_members sm where sm.role = 'admin') <= 1
     and (select sm.role from public.staff_members sm where sm.user_id = p_user_id) = 'admin' then
    raise exception 'last_admin' using errcode = '42501';
  end if;

  update public.staff_members sm set role = p_role where sm.user_id = p_user_id;
end;
$$;

create or replace function public.studio_remove_staff(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- is_admin() is NULL for someone who is not staff at all, and a plain
  -- `not NULL` never fires, so the test is written to fail closed.
  if public.is_admin() is not true then
    raise exception 'not_admin' using errcode = '42501';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'cannot_remove_yourself' using errcode = '42501';
  end if;

  if (select sm.role from public.staff_members sm where sm.user_id = p_user_id) = 'admin'
     and (select count(*) from public.staff_members sm where sm.role = 'admin') <= 1 then
    raise exception 'last_admin' using errcode = '42501';
  end if;

  delete from public.staff_members sm where sm.user_id = p_user_id;

  -- The work stays: a removed staff member's conversations go back to the pool.
  update public.conversations c set assigned_staff_id = null where c.assigned_staff_id = p_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke all on function public.studio_overview() from public, anon;
revoke all on function public.studio_analytics() from public, anon;
revoke all on function public.studio_staff_activity() from public, anon;
revoke all on function public.studio_list_users(text) from public, anon;
revoke all on function public.studio_add_staff(text, text) from public, anon;
revoke all on function public.studio_set_staff_role(uuid, text) from public, anon;
revoke all on function public.studio_remove_staff(uuid) from public, anon;

grant execute on function public.studio_overview() to authenticated;
grant execute on function public.studio_analytics() to authenticated;
grant execute on function public.studio_staff_activity() to authenticated;
grant execute on function public.studio_list_users(text) to authenticated;
grant execute on function public.studio_add_staff(text, text) to authenticated;
grant execute on function public.studio_set_staff_role(uuid, text) to authenticated;
grant execute on function public.studio_remove_staff(uuid) to authenticated;
