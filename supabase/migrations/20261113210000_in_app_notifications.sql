begin;

alter table public.messages
  add column story_reply_to_id uuid
    references public.user_stories (id) on delete set null;

create index messages_story_reply_to_idx
  on public.messages (story_reply_to_id)
  where story_reply_to_id is not null;

create function public.guard_message_story_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  story_owner uuid;
begin
  if new.story_reply_to_id is null then
    return new;
  end if;

  select story.user_id
    into story_owner
    from public.user_stories as story
    where story.id = new.story_reply_to_id
      and story.expires_at > pg_catalog.now()
      and public.can_view_user_story(story.user_id, story.expires_at);

  if story_owner is null
    or story_owner = new.sender_id
    or not exists (
      select 1
      from public.conversations as conversation
      join public.conversation_members as sender
        on sender.conversation_id = conversation.id
        and sender.user_id = new.sender_id
        and sender.left_at is null
      join public.conversation_members as author
        on author.conversation_id = conversation.id
        and author.user_id = story_owner
        and author.left_at is null
      where conversation.id = new.conversation_id
        and conversation.type = 'direct'
        and (
          select pg_catalog.count(*)
          from public.conversation_members as active_member
          where active_member.conversation_id = conversation.id
            and active_member.left_at is null
        ) = 2
    )
  then
    raise exception using errcode = '22023', message = 'Story reply target is unavailable';
  end if;

  return new;
end;
$$;

create trigger messages_guard_story_reply
  before insert on public.messages
  for each row execute function public.guard_message_story_reply();
revoke all on function public.guard_message_story_reply() from public, anon, authenticated;

create table public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  notification_type text not null check (
    notification_type in ('message', 'story_reply', 'contact_request', 'story_reaction')
  ),
  conversation_id uuid references public.conversations (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  contact_request_id uuid references public.contact_requests (id) on delete cascade,
  story_id uuid references public.user_stories (id) on delete cascade,
  reaction text,
  created_at timestamptz not null default pg_catalog.now(),
  read_at timestamptz,
  constraint user_notifications_target_check check (
    (
      notification_type = 'message'
      and conversation_id is not null
      and message_id is not null
      and contact_request_id is null
      and story_id is null
      and reaction is null
    ) or (
      notification_type = 'story_reply'
      and conversation_id is not null
      and message_id is not null
      and story_id is not null
      and contact_request_id is null
      and reaction is null
    ) or (
      notification_type = 'contact_request'
      and contact_request_id is not null
      and conversation_id is null
      and message_id is null
      and story_id is null
      and reaction is null
    ) or (
      notification_type = 'story_reaction'
      and story_id is not null
      and reaction is not null
      and conversation_id is null
      and message_id is null
      and contact_request_id is null
    )
  )
);

create index user_notifications_recipient_created_idx
  on public.user_notifications (recipient_id, created_at desc, id desc);
create index user_notifications_unread_idx
  on public.user_notifications (recipient_id, created_at desc)
  where read_at is null;

alter table public.user_notifications enable row level security;
revoke all on public.user_notifications from public, anon, authenticated;
grant select on public.user_notifications to authenticated;

create policy "users read their own notifications"
  on public.user_notifications for select to authenticated
  using (recipient_id = (select auth.uid()));

create function public.create_message_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_notifications (
    recipient_id,
    actor_id,
    notification_type,
    conversation_id,
    message_id,
    story_id
  )
  select
    member.user_id,
    new.sender_id,
    case
      when new.story_reply_to_id is null then 'message'
      else 'story_reply'
    end,
    new.conversation_id,
    new.id,
    new.story_reply_to_id
  from public.conversation_members as member
  where member.conversation_id = new.conversation_id
    and member.left_at is null
    and member.user_id <> new.sender_id
    and (
      new.story_reply_to_id is null
      or member.user_id = (
        select story.user_id
        from public.user_stories as story
        where story.id = new.story_reply_to_id
      )
    );
  return new;
end;
$$;

create trigger messages_create_notifications
  after insert on public.messages
  for each row execute function public.create_message_notifications();
revoke all on function public.create_message_notifications() from public, anon, authenticated;

create function public.create_contact_request_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_notifications (
    recipient_id,
    actor_id,
    notification_type,
    contact_request_id
  )
  values (
    new.to_user_id,
    new.from_user_id,
    'contact_request',
    new.id
  );
  return new;
end;
$$;

create trigger contact_requests_create_notification
  after insert on public.contact_requests
  for each row execute function public.create_contact_request_notification();
revoke all on function public.create_contact_request_notification() from public, anon, authenticated;

create function public.create_story_reaction_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  story_owner uuid;
begin
  if tg_op = 'UPDATE' and old.reaction is not distinct from new.reaction then
    return new;
  end if;

  select story.user_id into story_owner
    from public.user_stories as story
    where story.id = new.story_id;

  if story_owner is not null and story_owner <> new.reactor_id then
    insert into public.user_notifications (
      recipient_id,
      actor_id,
      notification_type,
      story_id,
      reaction
    )
    values (
      story_owner,
      new.reactor_id,
      'story_reaction',
      new.story_id,
      new.reaction
    );
  end if;
  return new;
end;
$$;

create trigger story_reactions_create_notification
  after insert or update on public.story_reactions
  for each row execute function public.create_story_reaction_notification();
revoke all on function public.create_story_reaction_notification() from public, anon, authenticated;

create function public.list_my_notifications(notification_limit integer default 50)
returns table (
  notification_id uuid,
  actor_id uuid,
  actor_display_name text,
  actor_chatter_tag text,
  notification_type text,
  conversation_id uuid,
  contact_request_id uuid,
  story_id uuid,
  reaction text,
  created_at timestamptz,
  read_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    notification.id,
    notification.actor_id,
    actor.display_name,
    actor.chatter_tag,
    notification.notification_type,
    notification.conversation_id,
    notification.contact_request_id,
    notification.story_id,
    notification.reaction,
    notification.created_at,
    notification.read_at
  from public.user_notifications as notification
  left join public.profiles as actor on actor.id = notification.actor_id
  where notification.recipient_id = (select auth.uid())
    and (
      notification.notification_type <> 'story_reaction'
      or exists (
        select 1
        from public.user_stories as story
        where story.id = notification.story_id
          and story.expires_at > pg_catalog.now()
      )
    )
  order by notification.created_at desc, notification.id desc
  limit greatest(1, least(coalesce(notification_limit, 50), 100));
$$;

create function public.mark_my_notifications_read(notification_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  changed_count integer;
begin
  if actor_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if notification_ids is not null and pg_catalog.cardinality(notification_ids) > 100 then
    raise exception using errcode = '22023', message = 'Too many notifications were requested';
  end if;

  update public.user_notifications
    set read_at = pg_catalog.now()
    where recipient_id = actor_id
      and read_at is null
      and (notification_ids is null or id = any(notification_ids));
  get diagnostics changed_count = row_count;
  return changed_count;
end;
$$;

revoke all on function public.list_my_notifications(integer) from public, anon;
revoke all on function public.mark_my_notifications_read(uuid[]) from public, anon;
grant execute on function public.list_my_notifications(integer) to authenticated;
grant execute on function public.mark_my_notifications_read(uuid[]) to authenticated;

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'user_notifications'
  ) then
    alter publication supabase_realtime add table public.user_notifications;
  end if;
end;
$$;

commit;
