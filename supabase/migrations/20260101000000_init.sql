-- Golpo v1.0 — initial schema, authorization, and storage setup.
--
-- Authorization model:
--   * Every table is protected by RLS. Nothing is readable or writable without a
--     policy that ties the row to auth.uid().
--   * Conversations and memberships are created only by trusted SECURITY DEFINER
--     functions, never by a client insert. A browser cannot add a participant to a
--     conversation or invent a conversation.
--   * Messages are immutable once written: there is no update or delete policy.
--   * Protected columns (ids, timestamps, membership, message bodies) are guarded
--     by triggers so a permitted UPDATE cannot be used to rewrite them.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length check (char_length(btrim(display_name)) between 1 and 40),
  constraint profiles_avatar_path_length check (avatar_path is null or char_length(avatar_path) <= 400)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'direct',
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_type_supported check (type in ('direct'))
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (conversation_id, user_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  -- client_id makes a retried send idempotent: the same optimistic message keeps
  -- the same id, so a duplicate insert cannot create a second row.
  client_id uuid not null default gen_random_uuid(),
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  deleted_at timestamptz,
  constraint messages_body_length check (char_length(btrim(body)) between 1 and 4000),
  constraint messages_sender_client_key unique (sender_id, client_id)
);

create index conversation_members_user_idx on public.conversation_members (user_id);
create index messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc, id desc);
create index conversations_updated_idx on public.conversations (updated_at desc);

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER so a membership check never recurses through the
-- conversation_members RLS policy.
create or replace function public.is_conversation_member(p_conversation uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = p_conversation
      and cm.user_id = auth.uid()
  );
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- A profile's identity and creation time never change, whatever the client sends.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.id = old.id;
  new.created_at = old.created_at;
  return new;
end;
$$;

-- A member may only move their own read cursor.
create or replace function public.protect_membership_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.conversation_id <> old.conversation_id
     or new.user_id <> old.user_id
     or new.joined_at <> old.joined_at then
    raise exception 'membership columns are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.touch_conversation_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations
     set updated_at = now()
   where id = new.conversation_id;
  return null;
end;
$$;

-- Create the profile row for a new auth user. The display name comes from the
-- sign-up metadata and falls back to the email local part.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        'Golpo user'
      ),
      40
    )
  );
  return new;
end;
$$;

-- Trusted conversation creation. The caller can only ever name the other
-- participant; identity comes from auth.uid(), never from the request body.
create or replace function public.get_or_create_direct_conversation(p_other_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_conversation uuid;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if p_other_user is null or p_other_user = v_me then
    raise exception 'invalid_participant' using errcode = '22023';
  end if;

  if not exists (select 1 from public.profiles p where p.id = p_other_user) then
    raise exception 'participant_not_found' using errcode = 'P0002';
  end if;

  -- Serialise concurrent creation between the same pair so two clicks cannot
  -- produce two conversations.
  perform pg_advisory_xact_lock(
    hashtextextended(
      least(v_me::text, p_other_user::text) || ':' || greatest(v_me::text, p_other_user::text),
      0
    )
  );

  select c.id
    into v_conversation
  from public.conversations c
  join public.conversation_members a
    on a.conversation_id = c.id and a.user_id = v_me
  join public.conversation_members b
    on b.conversation_id = c.id and b.user_id = p_other_user
  where c.type = 'direct'
  limit 1;

  if v_conversation is not null then
    return v_conversation;
  end if;

  insert into public.conversations (type, created_by)
  values ('direct', v_me)
  returning id into v_conversation;

  insert into public.conversation_members (conversation_id, user_id, last_read_at)
  values
    (v_conversation, v_me, now()),
    (v_conversation, p_other_user, now());

  return v_conversation;
end;
$$;

-- The conversation list in one round trip: the other participant, the latest
-- message, and the caller's unread count.
create or replace function public.list_conversations()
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
  unread_count bigint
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
    select cm.conversation_id, cm.user_id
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
    coalesce((
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.sender_id <> auth.uid()
        and m.deleted_at is null
        and m.created_at > coalesce(mine.last_read_at, to_timestamp(0))
    ), 0) as unread_count
  from mine
  join public.conversations c on c.id = mine.conversation_id
  join others o on o.conversation_id = c.id
  join public.profiles p on p.id = o.user_id
  left join lateral (
    select m.body, m.created_at, m.sender_id
    from public.messages m
    where m.conversation_id = c.id
      and m.deleted_at is null
    order by m.created_at desc, m.id desc
    limit 1
  ) last_msg on true
  order by coalesce(last_msg.created_at, c.updated_at) desc;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger profiles_protect_columns
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

create trigger conversations_set_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

create trigger conversation_members_protect_columns
  before update on public.conversation_members
  for each row execute function public.protect_membership_columns();

create trigger messages_touch_conversation
  after insert on public.messages
  for each row execute function public.touch_conversation_on_message();

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

-- profiles: signed-in users can see each other's display name and avatar, and
-- edit only their own row. There is no policy for insert or delete: rows are
-- created by the auth trigger and removed with the auth user.
create policy "profiles are readable by signed-in users"
  on public.profiles for select
  to authenticated
  using (true);

create policy "users update their own profile"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- conversations: visible only to members. Inserts happen through the trusted
-- function above, so no insert policy exists.
create policy "conversations are visible to their members"
  on public.conversations for select
  to authenticated
  using (public.is_conversation_member(id));

-- conversation_members: a member can see the membership of their own
-- conversations and update only their own read cursor.
create policy "memberships of my conversations are visible"
  on public.conversation_members for select
  to authenticated
  using (public.is_conversation_member(conversation_id));

create policy "users update their own read cursor"
  on public.conversation_members for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- messages: readable by members, writable only as yourself inside a
-- conversation you belong to. No update or delete policy: messages are final.
create policy "messages are visible to conversation members"
  on public.messages for select
  to authenticated
  using (public.is_conversation_member(conversation_id));

create policy "members send messages as themselves"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id)
  );

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke all on function public.is_conversation_member(uuid) from public, anon;
revoke all on function public.get_or_create_direct_conversation(uuid) from public, anon;
revoke all on function public.list_conversations() from public, anon;
revoke all on function public.handle_new_user() from public, anon;

grant execute on function public.is_conversation_member(uuid) to authenticated;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;
grant execute on function public.list_conversations() to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.messages;

-- ---------------------------------------------------------------------------
-- Storage: private avatars
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars are readable by signed-in users"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'avatars');

create policy "users upload their own avatar"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "users replace their own avatar"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "users delete their own avatar"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
