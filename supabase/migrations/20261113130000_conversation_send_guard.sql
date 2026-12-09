begin;

create function public.can_send_message_in_conversation(target_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and public.is_conversation_member(target_conversation_id)
    and not exists (
      select 1
      from public.conversations as conversation
      join public.conversation_members as peer
        on peer.conversation_id = conversation.id
        and peer.user_id <> (select auth.uid())
        and peer.left_at is null
      join public.user_blocks as block
        on (
          block.blocker_id = (select auth.uid())
          and block.blocked_id = peer.user_id
        ) or (
          block.blocked_id = (select auth.uid())
          and block.blocker_id = peer.user_id
        )
      where conversation.id = target_conversation_id
        and conversation.type = 'direct'
    );
$$;
revoke all on function public.can_send_message_in_conversation(uuid) from public, anon;
grant execute on function public.can_send_message_in_conversation(uuid) to authenticated;

create function public.guard_conversation_message_send()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sender_id is distinct from (select auth.uid())
    or not public.can_send_message_in_conversation(new.conversation_id)
  then
    raise exception using errcode = '42501', message = 'Conversation is unavailable';
  end if;
  return new;
end;
$$;

create trigger messages_guard_conversation_send
  before insert on public.messages
  for each row execute function public.guard_conversation_message_send();
revoke all on function public.guard_conversation_message_send() from public, anon, authenticated;

drop policy "conversation members upload chat attachments" on storage.objects;
create policy "conversation members upload chat attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-uploads'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.can_send_message_in_conversation((storage.foldername(name))[1]::uuid)
  );

commit;
