-- Golpo — user-to-support messaging.
--
-- Golpo is a private support inbox, not a messenger: every conversation belongs
-- to exactly one user and is shared by every authorised staff member (admins and
-- moderators). Assignment is organisational, never ownership.
--
-- Security posture:
--   * A user has exactly one conversation, enforced by a unique constraint on
--     conversations.user_id, and it is created only by
--     get_or_create_my_conversation().
--   * Staff membership is written by the service role only: there is no insert
--     or update policy, so a browser cannot make itself staff.
--   * A message's sender_role is set by send_message() from the database, never
--     by the client.
--   * Internal notes have no policy for anyone but staff, so a user reading the
--     table directly gets nothing.
--   * Conversation status and assignment are changed only through staff-only
--     functions; there is no UPDATE policy on conversations.

-- ---------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------

create table public.staff_members (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role text not null default 'moderator',
  created_at timestamptz not null default now(),
  constraint staff_members_role_supported check (role in ('admin', 'moderator'))
);

alter table public.staff_members enable row level security;

create or replace function public.staff_role()
returns text
language sql
security definer
set search_path = ''
stable
as $$
  select sm.role from public.staff_members sm where sm.user_id = auth.uid();
$$;

create or replace function public.is_staff()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select public.staff_role() is not null;
$$;

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select public.staff_role() = 'admin';
$$;

-- A staff member sees their own row; an admin sees the roster to assign work.
-- No insert, update or delete policy exists: only the service role writes here.
create policy "staff read their own row and admins read the roster"
  on public.staff_members for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- Conversations become support threads
-- ---------------------------------------------------------------------------

alter table public.conversations
  add column user_id uuid references public.profiles (id) on delete cascade,
  add column assigned_staff_id uuid references public.profiles (id) on delete set null,
  add column status text not null default 'open',
  add column last_message_at timestamptz;

-- Carry an existing direct conversation over as the thread of its first member.
update public.conversations c
   set user_id = m.user_id
  from (
    select distinct on (conversation_id) conversation_id, user_id
    from public.conversation_members
    order by conversation_id, joined_at
  ) m
 where m.conversation_id = c.id
   and c.user_id is null;

-- A conversation with no member has nobody who could ever read it.
delete from public.conversations where user_id is null;

alter table public.conversations
  alter column user_id set not null,
  add constraint conversations_user_key unique (user_id),
  add constraint conversations_status_supported check (status in ('open', 'pending', 'resolved')),
  drop constraint conversations_type_supported,
  drop column type,
  drop column created_by;

create index conversations_status_idx on public.conversations (status, updated_at desc);
create index conversations_assigned_idx on public.conversations (assigned_staff_id);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

alter table public.conversation_reads enable row level security;

-- True for the user the conversation belongs to and for every staff member.
-- SECURITY DEFINER so the check itself never recurses through a policy.
create or replace function public.can_access_conversation(p_conversation uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select public.is_staff()
      or exists (
        select 1
        from public.conversations c
        where c.id = p_conversation
          and c.user_id = auth.uid()
      );
$$;

-- ---------------------------------------------------------------------------
-- Retire the one-to-one model
-- ---------------------------------------------------------------------------
-- Policies, functions and the membership table of the direct-message model are
-- replaced here. Dropping the table needs the functions that referenced it gone
-- first, and those functions need the policies that referenced them gone first.

drop policy if exists "conversations are visible to their members" on public.conversations;
drop policy if exists "memberships of my conversations are visible" on public.conversation_members;
drop policy if exists "users update their own read cursor" on public.conversation_members;
drop policy if exists "messages are visible to conversation members" on public.messages;
drop policy if exists "attachments are readable by conversation members" on public.message_attachments;
drop policy if exists "reactions are readable by conversation members" on public.message_reactions;
drop policy if exists "members react as themselves" on public.message_reactions;
drop policy if exists "attachments are readable by conversation members" on storage.objects;
drop policy if exists "members upload attachments into their conversations" on storage.objects;

drop function if exists public.list_conversations();
drop function if exists public.get_or_create_direct_conversation(uuid);
drop function if exists public.send_message(uuid, uuid, text, jsonb, uuid);
drop function if exists public.can_use_attachment(text);
drop function if exists public.is_conversation_member(uuid);

insert into public.conversation_reads (conversation_id, user_id, last_read_at)
select cm.conversation_id, cm.user_id, coalesce(cm.last_read_at, now())
from public.conversation_members cm
on conflict do nothing;

alter publication supabase_realtime drop table public.conversation_members;
drop table public.conversation_members;

-- ---------------------------------------------------------------------------
-- Messages: the sender's role comes from the database
-- ---------------------------------------------------------------------------

alter table public.messages
  add column sender_role text not null default 'user',
  add constraint messages_sender_role_supported check (sender_role in ('user', 'staff'));

-- ---------------------------------------------------------------------------
-- Row Level Security for the support model
-- ---------------------------------------------------------------------------

create policy "a conversation is visible to its user and to staff"
  on public.conversations for select
  to authenticated
  using (user_id = auth.uid() or public.is_staff());

create policy "messages are visible to the conversation's user and to staff"
  on public.messages for select
  to authenticated
  using (public.can_access_conversation(conversation_id));

-- Messages have no insert, update or delete policy: send_message() is the only
-- writer, so the sender and the role can never disagree.

create policy "read cursors are visible to everyone with access"
  on public.conversation_reads for select
  to authenticated
  using (public.can_access_conversation(conversation_id));

create policy "people start their own read cursor"
  on public.conversation_reads for insert
  to authenticated
  with check (user_id = auth.uid() and public.can_access_conversation(conversation_id));

create policy "people move their own read cursor"
  on public.conversation_reads for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.can_access_conversation(conversation_id));

create policy "attachments are readable with access to the conversation"
  on public.message_attachments for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages m
      where m.id = message_id
        and public.can_access_conversation(m.conversation_id)
    )
  );

create policy "reactions are readable with access to the conversation"
  on public.message_reactions for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages m
      where m.id = message_id
        and public.can_access_conversation(m.conversation_id)
    )
  );

create policy "people react as themselves"
  on public.message_reactions for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.messages m
      where m.id = message_id
        and public.can_access_conversation(m.conversation_id)
    )
  );

-- ---------------------------------------------------------------------------
-- Internal notes: staff only
-- ---------------------------------------------------------------------------

create table public.conversation_internal_notes (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  constraint conversation_internal_notes_body_length check (char_length(btrim(body)) between 1 and 4000)
);

create index conversation_internal_notes_conversation_idx
  on public.conversation_internal_notes (conversation_id, created_at desc);

alter table public.conversation_internal_notes enable row level security;

create policy "internal notes are for staff"
  on public.conversation_internal_notes for select
  to authenticated
  using (public.is_staff());

create policy "staff write their own internal notes"
  on public.conversation_internal_notes for insert
  to authenticated
  with check (public.is_staff() and author_id = auth.uid());

create policy "staff edit their own internal notes"
  on public.conversation_internal_notes for update
  to authenticated
  using (public.is_staff() and author_id = auth.uid())
  with check (author_id = auth.uid());

create policy "staff delete their own internal notes"
  on public.conversation_internal_notes for delete
  to authenticated
  using (public.is_staff() and author_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- A new message moves the thread forward, and moves its status on where the
-- rules say so:
--   * a user writing into a pending or resolved thread reopens it, because the
--     next move is the team's again;
--   * a staff reply to an open thread marks it waiting on the user.
create or replace function public.touch_conversation_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations c
     set updated_at = now(),
         last_message_at = new.created_at,
         status = case
           when new.sender_role = 'user' and c.status <> 'open' then 'open'
           when new.sender_role = 'staff' and c.status = 'open' then 'pending'
           else c.status
         end
   where c.id = new.conversation_id;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: attachment objects follow the conversation
-- ---------------------------------------------------------------------------

create or replace function public.can_access_attachment(p_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
stable
as $$
begin
  return public.can_access_conversation(((storage.foldername(p_name))[1])::uuid);
exception
  when others then
    return false;
end;
$$;

create policy "attachment objects are readable with conversation access"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'attachments' and public.can_access_attachment(name));

create policy "people with access upload attachment objects"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'attachments' and public.can_access_attachment(name));

-- ---------------------------------------------------------------------------
-- The user's side
-- ---------------------------------------------------------------------------

-- One support thread per user, created on first use.
create or replace function public.get_or_create_my_conversation()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- Serialise concurrent first calls so two tabs cannot both insert.
  perform pg_advisory_xact_lock(hashtextextended('support:' || v_me::text, 0));

  select c.id into v_id from public.conversations c where c.user_id = v_me;

  if v_id is null then
    insert into public.conversations (user_id, status)
    values (v_me, 'open')
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

create function public.list_my_conversation()
returns table (
  id uuid,
  status text,
  updated_at timestamptz,
  last_message_at timestamptz,
  last_message_body text,
  last_message_sender_id uuid,
  last_message_sender_role text,
  last_message_attachment_count integer,
  unread_count bigint,
  staff_last_read_at timestamptz
)
language sql
security definer
set search_path = ''
stable
as $$
  select
    c.id,
    c.status,
    c.updated_at,
    c.last_message_at,
    lm.body,
    lm.sender_id,
    lm.sender_role,
    coalesce(lm.attachment_count, 0),
    coalesce((
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.sender_role = 'staff'
        and m.deleted_at is null
        and m.created_at > coalesce(r.last_read_at, to_timestamp(0))
    ), 0),
    (
      select max(sr.last_read_at)
      from public.conversation_reads sr
      where sr.conversation_id = c.id
        and sr.user_id in (select sm.user_id from public.staff_members sm)
    )
  from public.conversations c
  left join public.conversation_reads r
    on r.conversation_id = c.id and r.user_id = auth.uid()
  left join lateral (
    select m.body, m.sender_id, m.sender_role, m.attachment_count, m.created_at
    from public.messages m
    where m.conversation_id = c.id
      and m.deleted_at is null
    order by m.created_at desc, m.id desc
    limit 1
  ) lm on true
  where c.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- The staff side
-- ---------------------------------------------------------------------------

create function public.list_support_inbox(
  p_status text default null,
  p_search text default null,
  p_assigned uuid default null,
  p_unassigned boolean default false
)
returns table (
  id uuid,
  user_id uuid,
  user_display_name text,
  user_avatar_path text,
  status text,
  assigned_staff_id uuid,
  assigned_staff_name text,
  last_message_body text,
  last_message_at timestamptz,
  last_message_sender_id uuid,
  last_message_sender_role text,
  last_message_attachment_count integer,
  updated_at timestamptz,
  unread_count bigint
)
language sql
security definer
set search_path = ''
stable
as $$
  select
    c.id,
    c.user_id,
    p.display_name,
    p.avatar_path,
    c.status,
    c.assigned_staff_id,
    sp.display_name,
    lm.body,
    lm.created_at,
    lm.sender_id,
    lm.sender_role,
    coalesce(lm.attachment_count, 0),
    c.updated_at,
    coalesce((
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.sender_role = 'user'
        and m.deleted_at is null
        and m.created_at > coalesce(r.last_read_at, to_timestamp(0))
    ), 0)
  from public.conversations c
  join public.profiles p on p.id = c.user_id
  left join public.profiles sp on sp.id = c.assigned_staff_id
  left join public.conversation_reads r
    on r.conversation_id = c.id and r.user_id = auth.uid()
  left join lateral (
    select m.body, m.created_at, m.sender_id, m.sender_role, m.attachment_count
    from public.messages m
    where m.conversation_id = c.id
      and m.deleted_at is null
    order by m.created_at desc, m.id desc
    limit 1
  ) lm on true
  where public.is_staff()
    and (p_status is null or c.status = p_status)
    and (p_assigned is null or c.assigned_staff_id = p_assigned)
    and (not coalesce(p_unassigned, false) or c.assigned_staff_id is null)
    and (
      p_search is null
      or btrim(p_search) = ''
      or p.display_name ilike '%' || btrim(p_search) || '%'
      or coalesce(lm.body, '') ilike '%' || btrim(p_search) || '%'
    )
  order by coalesce(lm.created_at, c.updated_at) desc;
$$;

-- Assignment is responsibility, not ownership: an admin can hand a thread to any
-- staff member, a moderator can only take one that is free or give back their own.
create or replace function public.assign_conversation(p_conversation uuid, p_staff uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_assigned uuid;
begin
  if not public.is_staff() then
    raise exception 'not_staff' using errcode = '42501';
  end if;

  select c.assigned_staff_id into v_assigned
  from public.conversations c
  where c.id = p_conversation;

  if not found then
    raise exception 'conversation_not_found' using errcode = 'P0002';
  end if;

  if p_staff is not null and not exists (
    select 1 from public.staff_members sm where sm.user_id = p_staff
  ) then
    raise exception 'not_a_staff_member' using errcode = '22023';
  end if;

  if public.is_admin() then
    update public.conversations c
       set assigned_staff_id = p_staff
     where c.id = p_conversation;
    return;
  end if;

  -- Moderator: only themselves, and never a thread someone else holds.
  if p_staff is not null and p_staff <> v_me then
    raise exception 'moderator_can_only_assign_themselves' using errcode = '42501';
  end if;

  if v_assigned is not null and v_assigned <> v_me then
    raise exception 'conversation_assigned_to_someone_else' using errcode = '42501';
  end if;

  update public.conversations c
     set assigned_staff_id = p_staff
   where c.id = p_conversation;
end;
$$;

create or replace function public.set_conversation_status(p_conversation uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'not_staff' using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('open', 'pending', 'resolved') then
    raise exception 'unsupported_status' using errcode = '22023';
  end if;

  update public.conversations c
     set status = p_status
   where c.id = p_conversation;

  if not found then
    raise exception 'conversation_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sending a message: the one trusted path
-- ---------------------------------------------------------------------------
-- The role is decided here: the conversation's own user writes as 'user', staff
-- write as 'staff', and nobody else writes at all.

create function public.send_message(
  p_conversation uuid,
  p_client_id uuid,
  p_body text,
  p_attachments jsonb default '[]'::jsonb,
  p_reply_to uuid default null
)
returns table (
  id uuid,
  conversation_id uuid,
  sender_id uuid,
  sender_role text,
  client_id uuid,
  body text,
  created_at timestamptz,
  updated_at timestamptz,
  deleted_at timestamptz,
  reply_to_id uuid,
  attachment_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_files jsonb := coalesce(p_attachments, '[]'::jsonb);
  v_file_count integer := jsonb_array_length(coalesce(p_attachments, '[]'::jsonb));
  v_owner uuid;
  v_role text;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select c.user_id into v_owner
  from public.conversations c
  where c.id = p_conversation;

  if v_owner is null then
    raise exception 'conversation_not_found' using errcode = 'P0002';
  end if;

  if v_me = v_owner then
    v_role := 'user';
  elsif public.is_staff() then
    v_role := 'staff';
  else
    raise exception 'no_access_to_conversation' using errcode = '42501';
  end if;

  if char_length(v_body) > 4000 then
    raise exception 'message_too_long' using errcode = '22001';
  end if;

  if v_file_count = 0 and v_body = '' then
    raise exception 'empty_message' using errcode = '22023';
  end if;

  if v_file_count > 4 then
    raise exception 'too_many_attachments' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(v_files) as f
    where (f ->> 'storage_path') is null
       or (f ->> 'storage_path') not like p_conversation::text || '/%'
  ) then
    raise exception 'attachment_outside_conversation' using errcode = '42501';
  end if;

  if p_reply_to is not null and not exists (
    select 1 from public.messages m
    where m.id = p_reply_to and m.conversation_id = p_conversation
  ) then
    raise exception 'invalid_reply_target' using errcode = '22023';
  end if;

  insert into public.messages as m
    (conversation_id, sender_id, sender_role, client_id, body, reply_to_id, attachment_count)
  values
    (p_conversation, v_me, v_role, coalesce(p_client_id, gen_random_uuid()), v_body, p_reply_to, v_file_count)
  on conflict (sender_id, client_id) do nothing
  returning m.id into v_id;

  if v_id is null then
    -- The same send already landed: hand back the stored row instead of a second one.
    select m.id into v_id
    from public.messages m
    where m.sender_id = v_me and m.client_id = p_client_id;
  else
    insert into public.message_attachments (message_id, storage_path, file_name, mime_type, size_bytes, width, height)
    select
      v_id,
      f ->> 'storage_path',
      left(coalesce(nullif(btrim(f ->> 'file_name'), ''), 'file'), 200),
      left(coalesce(nullif(btrim(f ->> 'mime_type'), ''), 'application/octet-stream'), 120),
      (f ->> 'size_bytes')::bigint,
      nullif(f ->> 'width', '')::integer,
      nullif(f ->> 'height', '')::integer
    from jsonb_array_elements(v_files) as f
    on conflict (message_id, storage_path) do nothing;
  end if;

  return query
    select m.id, m.conversation_id, m.sender_id, m.sender_role, m.client_id, m.body,
           m.created_at, m.updated_at, m.deleted_at, m.reply_to_id, m.attachment_count
    from public.messages m
    where m.id = v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke all on function public.staff_role() from public, anon;
revoke all on function public.is_staff() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.can_access_conversation(uuid) from public, anon;
revoke all on function public.can_access_attachment(text) from public, anon;
revoke all on function public.get_or_create_my_conversation() from public, anon;
revoke all on function public.list_my_conversation() from public, anon;
revoke all on function public.list_support_inbox(text, text, uuid, boolean) from public, anon;
revoke all on function public.assign_conversation(uuid, uuid) from public, anon;
revoke all on function public.set_conversation_status(uuid, text) from public, anon;
revoke all on function public.send_message(uuid, uuid, text, jsonb, uuid) from public, anon;

grant execute on function public.staff_role() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.can_access_conversation(uuid) to authenticated;
grant execute on function public.can_access_attachment(text) to authenticated;
grant execute on function public.get_or_create_my_conversation() to authenticated;
grant execute on function public.list_my_conversation() to authenticated;
grant execute on function public.list_support_inbox(text, text, uuid, boolean) to authenticated;
grant execute on function public.assign_conversation(uuid, uuid) to authenticated;
grant execute on function public.set_conversation_status(uuid, text) to authenticated;
grant execute on function public.send_message(uuid, uuid, text, jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.conversations;
alter publication supabase_realtime add table public.conversation_reads;
alter publication supabase_realtime add table public.conversation_internal_notes;
