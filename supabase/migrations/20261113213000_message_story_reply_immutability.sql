begin;

create function public.guard_message_story_reply_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.story_reply_to_id is distinct from old.story_reply_to_id
    and not (
      old.story_reply_to_id is not null
      and new.story_reply_to_id is null
      and not exists (
        select 1
        from public.user_stories as story
        where story.id = old.story_reply_to_id
      )
    )
  then
    raise exception using errcode = '42501', message = 'Story reply target is immutable';
  end if;
  return new;
end;
$$;

create trigger messages_guard_story_reply_update
  before update on public.messages
  for each row execute function public.guard_message_story_reply_update();
revoke all on function public.guard_message_story_reply_update() from public, anon, authenticated;

commit;
