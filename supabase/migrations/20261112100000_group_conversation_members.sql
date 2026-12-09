begin;

create function public.list_conversation_members(target_conversation_id uuid)
returns table (
  user_id uuid,
  display_name text,
  chatter_tag text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    member.user_id,
    profile.display_name,
    profile.chatter_tag
  from public.conversation_members as member
  join public.profiles as profile on profile.id = member.user_id
  where member.conversation_id = target_conversation_id
    and member.left_at is null
    and public.is_conversation_member(target_conversation_id)
  order by profile.display_name, member.user_id;
$$;

revoke all on function public.list_conversation_members(uuid) from public, anon;
grant execute on function public.list_conversation_members(uuid) to authenticated;

commit;
