-- Golpo — authorization boundary tests for the support inbox.
--
-- Runs entirely inside one transaction that is rolled back, so no test account
-- survives. Every block raises 'ASSERT FAILED: ...' when an expectation is
-- broken; a run with no error is a pass. Each actor is switched in with
-- `set local role authenticated` plus a JWT claim, which is what the API does.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/support_rls.sql

begin;

-- Test accounts: two users, one admin and one moderator.
insert into auth.users
  (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at, raw_user_meta_data, raw_app_meta_data)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'alice@test.local', now(), now(), now(), '{"display_name":"Alice"}', '{}'),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'bob@test.local', now(), now(), now(), '{"display_name":"Bob"}', '{}'),
  ('00000000-0000-0000-0000-000000000000', '33333333-3333-3333-3333-333333333333', 'authenticated', 'authenticated', 'carol@test.local', now(), now(), now(), '{"display_name":"Carol"}', '{}'),
  ('00000000-0000-0000-0000-000000000000', '44444444-4444-4444-4444-444444444444', 'authenticated', 'authenticated', 'dave@test.local', now(), now(), now(), '{"display_name":"Dave"}', '{}');

insert into public.staff_members (user_id, role)
values
  ('33333333-3333-3333-3333-333333333333', 'admin'),
  ('44444444-4444-4444-4444-444444444444', 'moderator');

-- ---------------------------------------------------------------------------
-- Alice: an ordinary user
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_conv uuid;
  v_again uuid;
  v_msg uuid;
begin
  v_conv := public.get_or_create_my_conversation();
  v_again := public.get_or_create_my_conversation();
  if v_conv is null or v_conv <> v_again then
    raise exception 'ASSERT FAILED: a user should get exactly one thread';
  end if;
  perform set_config('golpo.alice_conv', v_conv::text, true);

  if (select count(*) from public.conversations) <> 1 then
    raise exception 'ASSERT FAILED: alice should see only her own conversation';
  end if;

  select id into v_msg from public.send_message(v_conv, gen_random_uuid(), 'hello support');
  if not exists (
    select 1 from public.messages m where m.id = v_msg and m.sender_role = 'user'
  ) then
    raise exception 'ASSERT FAILED: a user message should be recorded with the user role';
  end if;

  -- No insert policy on messages: a browser cannot write a row directly.
  begin
    insert into public.messages (conversation_id, sender_id, body)
    values (v_conv, auth.uid(), 'inserted directly');
    raise exception 'ASSERT FAILED: alice inserted a message without send_message';
  exception when others then
    if sqlerrm like 'ASSERT FAILED%' then raise; end if;
  end;

  -- No update policy on conversations: status and assignment are staff-only.
  update public.conversations set status = 'resolved' where id = v_conv;
  if (select status from public.conversations where id = v_conv) <> 'open' then
    raise exception 'ASSERT FAILED: alice changed her conversation status';
  end if;

  -- Staff records and internal notes are invisible to a user.
  if (select count(*) from public.staff_members) <> 0 then
    raise exception 'ASSERT FAILED: alice can read the staff roster';
  end if;

  if (select count(*) from public.conversation_internal_notes) <> 0 then
    raise exception 'ASSERT FAILED: alice can read internal notes';
  end if;

  begin
    insert into public.staff_members (user_id, role) values (auth.uid(), 'admin');
    raise exception 'ASSERT FAILED: alice made herself staff';
  exception when others then
    if sqlerrm like 'ASSERT FAILED%' then raise; end if;
  end;

  begin
    insert into public.conversation_internal_notes (conversation_id, author_id, body)
    values (v_conv, auth.uid(), 'note from a user');
    raise exception 'ASSERT FAILED: alice wrote an internal note';
  exception when others then
    if sqlerrm like 'ASSERT FAILED%' then raise; end if;
  end;

  begin
    perform 1 from public.list_support_inbox();
    if (select count(*) from public.list_support_inbox()) <> 0 then
      raise exception 'ASSERT FAILED: alice sees the staff inbox';
    end if;
  exception when others then
    if sqlerrm like 'ASSERT FAILED%' then raise; end if;
  end;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Bob: a second user, who must not reach Alice's thread
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  v_alice uuid := current_setting('golpo.alice_conv')::uuid;
  v_mine uuid;
begin
  if (select count(*) from public.conversations) <> 0 then
    raise exception 'ASSERT FAILED: bob can read alice''s conversation';
  end if;

  if (select count(*) from public.messages) <> 0 then
    raise exception 'ASSERT FAILED: bob can read alice''s messages';
  end if;

  if (select count(*) from public.conversation_reads) <> 0 then
    raise exception 'ASSERT FAILED: bob can read alice''s read cursor';
  end if;

  begin
    perform public.send_message(v_alice, gen_random_uuid(), 'bob was here');
    raise exception 'ASSERT FAILED: bob sent a message into alice''s conversation';
  exception when others then
    if sqlerrm like 'ASSERT FAILED%' then raise; end if;
  end;

  begin
    insert into public.conversation_reads (conversation_id, user_id, last_read_at)
    values (v_alice, auth.uid(), now());
    raise exception 'ASSERT FAILED: bob moved a read cursor on alice''s conversation';
  exception when others then
    if sqlerrm like 'ASSERT FAILED%' then raise; end if;
  end;

  update public.conversations set assigned_staff_id = auth.uid() where id = v_alice;
  if exists (select 1 from public.conversations where assigned_staff_id = auth.uid()) then
    raise exception 'ASSERT FAILED: bob assigned himself to alice''s conversation';
  end if;

  v_mine := public.get_or_create_my_conversation();
  if v_mine = v_alice then
    raise exception 'ASSERT FAILED: bob shares alice''s conversation';
  end if;
  perform set_config('golpo.bob_conv', v_mine::text, true);
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Carol: an admin
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  v_alice uuid := current_setting('golpo.alice_conv')::uuid;
  v_msg uuid;
begin
  if (select count(*) from public.list_support_inbox()) <> 2 then
    raise exception 'ASSERT FAILED: an admin should see both conversations';
  end if;

  if (select count(*) from public.messages where conversation_id = v_alice) <> 1 then
    raise exception 'ASSERT FAILED: an admin should read alice''s thread';
  end if;

  if (select count(*) from public.staff_members) <> 2 then
    raise exception 'ASSERT FAILED: an admin should see the staff roster';
  end if;

  select id into v_msg from public.send_message(v_alice, gen_random_uuid(), 'hi alice, we are on it');
  if not exists (select 1 from public.messages m where m.id = v_msg and m.sender_role = 'staff') then
    raise exception 'ASSERT FAILED: a staff reply should be recorded with the staff role';
  end if;

  if (select status from public.conversations where id = v_alice) <> 'pending' then
    raise exception 'ASSERT FAILED: a staff reply should move an open thread to pending';
  end if;

  insert into public.conversation_internal_notes (conversation_id, author_id, body)
  values (v_alice, auth.uid(), 'checking the account');
  if (select count(*) from public.conversation_internal_notes where conversation_id = v_alice) <> 1 then
    raise exception 'ASSERT FAILED: an admin should read internal notes';
  end if;

  perform public.assign_conversation(v_alice, '44444444-4444-4444-4444-444444444444');
  if (select assigned_staff_id from public.conversations where id = v_alice)
     is distinct from '44444444-4444-4444-4444-444444444444'::uuid then
    raise exception 'ASSERT FAILED: an admin should assign a conversation to any staff member';
  end if;

  perform public.set_conversation_status(v_alice, 'resolved');
  if (select status from public.conversations where id = v_alice) <> 'resolved' then
    raise exception 'ASSERT FAILED: an admin should change the status';
  end if;

  -- A staff member cannot post a note under someone else's name.
  begin
    insert into public.conversation_internal_notes (conversation_id, author_id, body)
    values (v_alice, '44444444-4444-4444-4444-444444444444', 'not mine');
    raise exception 'ASSERT FAILED: carol wrote a note as dave';
  exception when others then
    if sqlerrm like 'ASSERT FAILED%' then raise; end if;
  end;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Dave: a moderator
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';

do $$
declare
  v_alice uuid := current_setting('golpo.alice_conv')::uuid;
begin
  -- The thread is assigned to Dave, so he can hand it back.
  perform public.assign_conversation(v_alice, null);
  if (select assigned_staff_id from public.conversations where id = v_alice) is not null then
    raise exception 'ASSERT FAILED: a moderator should release their own assignment';
  end if;

  -- A moderator cannot hand a thread to someone else.
  begin
    perform public.assign_conversation(v_alice, '33333333-3333-3333-3333-333333333333');
    raise exception 'ASSERT FAILED: a moderator assigned a conversation to an admin';
  exception when others then
    if sqlerrm like 'ASSERT FAILED%' then raise; end if;
  end;

  perform public.assign_conversation(v_alice, auth.uid());
  if (select assigned_staff_id from public.conversations where id = v_alice) <> auth.uid() then
    raise exception 'ASSERT FAILED: a moderator should assign a free conversation to themselves';
  end if;

  if (select count(*) from public.conversation_internal_notes) <> 1 then
    raise exception 'ASSERT FAILED: a moderator should read internal notes';
  end if;

  perform public.set_conversation_status(v_alice, 'pending');
  if (select status from public.conversations where id = v_alice) <> 'pending' then
    raise exception 'ASSERT FAILED: a moderator should change the status';
  end if;
end $$;

reset role;

-- Put the thread back on the resolved shelf so the reopen rule can be tested.
update public.conversations
   set status = 'resolved'
 where id = current_setting('golpo.alice_conv')::uuid;

-- The role check works for a signed-out caller too: no claim, no access.
set local role anon;

do $$
begin
  if (select count(*) from public.conversations) <> 0 then
    raise exception 'ASSERT FAILED: an unauthenticated caller reads conversations';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Alice again: a new user message reopens a resolved thread
-- ---------------------------------------------------------------------------

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  v_alice uuid := current_setting('golpo.alice_conv')::uuid;
begin
  perform public.send_message(v_alice, gen_random_uuid(), 'thanks, still broken');
  if (select status from public.conversations where id = v_alice) <> 'open' then
    raise exception 'ASSERT FAILED: a user message should reopen a resolved thread';
  end if;

  if (select count(*) from public.conversation_internal_notes) <> 0 then
    raise exception 'ASSERT FAILED: alice can read internal notes after the staff wrote one';
  end if;

  if (select count(*) from public.messages where sender_role = 'staff') <> 1 then
    raise exception 'ASSERT FAILED: alice cannot read the staff reply';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Final state, checked as the database owner
-- ---------------------------------------------------------------------------

do $$
declare
  v_alice uuid := current_setting('golpo.alice_conv')::uuid;
begin
  if (select count(*) from public.conversations) <> 2 then
    raise exception 'ASSERT FAILED: unexpected conversation count';
  end if;

  if (select count(*) from public.messages where conversation_id = v_alice) <> 3 then
    raise exception 'ASSERT FAILED: unexpected message count in alice''s thread';
  end if;
end $$;

rollback;
