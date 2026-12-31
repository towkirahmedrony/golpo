-- Golpo — attachments, replies, reactions and read receipts.
--
-- Everything here stays inside the model the app already uses: a message belongs
-- to a conversation, and only the two members of that conversation can read,
-- write or react to anything in it. Nothing is trusted from the browser: the
-- sender is always auth.uid(), the storage folder is always the conversation
-- being written to, and the reply target must be a message of that conversation.

-- ---------------------------------------------------------------------------
-- Messages: reply target, attachment counter, attachment-only bodies
-- ---------------------------------------------------------------------------

alter table public.messages
  add column reply_to_id uuid references public.messages (id) on delete set null,
  add column attachment_count integer not null default 0,
  add constraint messages_attachment_count_range check (attachment_count between 0 and 4);

-- A message with a photo or a file has no text. `send_message` below refuses a
-- row that has neither, so the empty body itself is no longer the only guard.
alter table public.messages drop constraint messages_body_length;
alter table public.messages add constraint messages_body_length check (char_length(btrim(body)) <= 4000);

-- ---------------------------------------------------------------------------
-- Attachments
-- ---------------------------------------------------------------------------

create table public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  -- Path inside the private `attachments` bucket: <conversation_id>/<uuid>.<ext>
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  width integer,
  height integer,
  created_at timestamptz not null default now(),
  constraint message_attachments_path_key unique (message_id, storage_path),
  constraint message_attachments_name_length check (char_length(file_name) between 1 and 200),
  constraint message_attachments_path_length check (char_length(storage_path) between 1 and 300),
  constraint message_attachments_size_range check (size_bytes > 0 and size_bytes <= 10485760),
  constraint message_attachments_dimensions check (
    (width is null and height is null) or (width > 0 and height > 0)
  )
);

create index message_attachments_message_idx on public.message_attachments (message_id);

alter table public.message_attachments enable row level security;

create policy "attachments are readable by conversation members"
  on public.message_attachments for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );

create policy "senders attach files to their own message"
  on public.message_attachments for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.messages m
      where m.id = message_id and m.sender_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- Reactions
-- ---------------------------------------------------------------------------

create table public.message_reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji),
  constraint message_reactions_emoji_length check (char_length(emoji) between 1 and 8)
);

create index message_reactions_message_idx on public.message_reactions (message_id);

alter table public.message_reactions enable row level security;

create policy "reactions are readable by conversation members"
  on public.message_reactions for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );

create policy "members react as themselves"
  on public.message_reactions for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );

create policy "people remove their own reaction"
  on public.message_reactions for delete
  to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Sending a message: the one trusted path
-- ---------------------------------------------------------------------------
-- The browser no longer inserts into `messages` directly. This function checks
-- membership, the reply target, the attachment list and the body in one place,
-- then writes the message and its attachments together, so a half-written
-- message with a file that never arrives cannot exist.

drop policy if exists "members send messages as themselves" on public.messages;

create or replace function public.send_message(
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
  v_id uuid;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if p_conversation is null or not public.is_conversation_member(p_conversation) then
    raise exception 'not_a_member' using errcode = '42501';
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

  insert into public.messages as m (conversation_id, sender_id, client_id, body, reply_to_id, attachment_count)
  values (p_conversation, v_me, coalesce(p_client_id, gen_random_uuid()), v_body, p_reply_to, v_file_count)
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
    select m.id, m.conversation_id, m.sender_id, m.client_id, m.body,
           m.created_at, m.updated_at, m.deleted_at, m.reply_to_id, m.attachment_count
    from public.messages m
    where m.id = v_id;
end;
$$;

revoke all on function public.send_message(uuid, uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.send_message(uuid, uuid, text, jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Conversation list: attachment preview and the other reader's cursor
-- ---------------------------------------------------------------------------
-- The column list changes, so the function has to be dropped and rebuilt.

drop function if exists public.list_conversations();

create function public.list_conversations()
returns table (
  id uuid,
  type text,
  updated_at timestamptz,
  other_user_id uuid,
  other_display_name text,
  other_avatar_path text,
  last_message_body text,
  last_message_at timestamptz,
  last_message_sender_id uuid,
  last_message_attachment_count integer,
  unread_count bigint,
  other_last_read_at timestamptz
)
language sql
security definer
set search_path = ''
stable
as $$
  with mine as (
    select cm.conversation_id, cm.last_read_at
    from public.conversation_members cm
    where cm.user_id = auth.uid()
  ),
  others as (
    select cm.conversation_id, cm.user_id, cm.last_read_at
    from public.conversation_members cm
    where cm.user_id <> auth.uid()
  )
  select
    c.id,
    c.type,
    c.updated_at,
    o.user_id as other_user_id,
    p.display_name as other_display_name,
    p.avatar_path as other_avatar_path,
    last_msg.body as last_message_body,
    last_msg.created_at as last_message_at,
    last_msg.sender_id as last_message_sender_id,
    coalesce(last_msg.attachment_count, 0) as last_message_attachment_count,
    coalesce((
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.sender_id <> auth.uid()
        and m.deleted_at is null
        and m.created_at > coalesce(mine.last_read_at, to_timestamp(0))
    ), 0) as unread_count,
    o.last_read_at as other_last_read_at
  from mine
  join public.conversations c on c.id = mine.conversation_id
  join others o on o.conversation_id = c.id
  join public.profiles p on p.id = o.user_id
  left join lateral (
    select m.body, m.created_at, m.sender_id, m.attachment_count
    from public.messages m
    where m.conversation_id = c.id
      and m.deleted_at is null
    order by m.created_at desc, m.id desc
    limit 1
  ) last_msg on true
  order by coalesce(last_msg.created_at, c.updated_at) desc;
$$;

revoke all on function public.list_conversations() from public, anon;
grant execute on function public.list_conversations() to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.message_reactions;
alter publication supabase_realtime add table public.conversation_members;

-- ---------------------------------------------------------------------------
-- Storage: private attachments, one folder per conversation
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'attachments',
  'attachments',
  false,
  10485760,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/zip',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do nothing;

-- True only when the object sits in a conversation folder the caller belongs to.
-- A path that is not a conversation id is simply not theirs.
create or replace function public.can_use_attachment(p_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
stable
as $$
begin
  return public.is_conversation_member(((storage.foldername(p_name))[1])::uuid);
exception
  when others then
    return false;
end;
$$;

revoke all on function public.can_use_attachment(text) from public, anon;
grant execute on function public.can_use_attachment(text) to authenticated;

create policy "attachments are readable by conversation members"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'attachments' and public.can_use_attachment(name));

create policy "members upload attachments into their conversations"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'attachments' and public.can_use_attachment(name));

create policy "uploaders remove their own attachments"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'attachments' and owner = auth.uid());
