begin;

create or replace function public.can_access_call(target_call_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.call_sessions as call
      where call.id = target_call_id
        and (call.caller_id = (select auth.uid()) or call.callee_id = (select auth.uid()))
        and (
          (
            call.expires_at > pg_catalog.now()
            and call.status in ('ringing', 'accepted')
            and public.can_send_message_in_conversation(call.conversation_id)
          )
          or (
            call.status in ('declined', 'ended')
            and call.expires_at > pg_catalog.now() - interval '2 minutes'
          )
        )
    );
$$;
revoke all on function public.can_access_call(uuid) from public, anon;
grant execute on function public.can_access_call(uuid) to authenticated;

commit;
