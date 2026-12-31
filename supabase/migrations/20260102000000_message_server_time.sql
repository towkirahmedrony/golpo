-- Golpo — message timestamps come from the server.
--
-- The insert policy on public.messages lets a member write a row for a
-- conversation they belong to, but nothing stopped that member from sending
-- their own created_at. A backdated or post-dated row breaks ordering for both
-- people in the thread, so the server clock now owns the three timestamp
-- columns and the client's values are ignored.

create or replace function public.force_message_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := now();
  new.updated_at := null;
  new.deleted_at := null;
  return new;
end;
$$;

revoke all on function public.force_message_timestamps() from public, anon, authenticated;

create trigger messages_force_timestamps
  before insert on public.messages
  for each row execute function public.force_message_timestamps();
