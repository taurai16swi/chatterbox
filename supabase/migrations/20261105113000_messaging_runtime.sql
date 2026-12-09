begin;

create table public.waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  email text not null unique check (email = lower(email)),
  country text not null check (char_length(country) <= 80),
  chatter_tag text not null,
  tag_normalized text not null unique,
  features text[] not null default '{}'
    check (cardinality(features) <= 3),
  referral_source text,
  consent_at timestamptz not null,
  email_verified_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.waitlist_signups enable row level security;
revoke all on table public.waitlist_signups from public, anon, authenticated;
grant insert on table public.waitlist_signups to service_role;

create function public.record_message_receipts(
  requested_message_ids uuid[],
  mark_as_read boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;

  if requested_message_ids is null
    or cardinality(requested_message_ids) not between 1 and 100
    or array_position(requested_message_ids, null) is not null
    or cardinality(requested_message_ids) <> (
      select count(distinct requested.message_id)
      from unnest(requested_message_ids) as requested(message_id)
    )
  then
    raise exception using errcode = '22023', message = 'Invalid message receipts';
  end if;

  if exists (
    select 1
    from unnest(requested_message_ids) as requested(message_id)
    left join public.messages as message on message.id = requested.message_id
    where message.id is null
      or message.sender_id = actor_id
      or not public.is_conversation_member(message.conversation_id)
  ) then
    raise exception using errcode = '42501', message = 'Messages are unavailable';
  end if;

  insert into public.message_receipts (
    conversation_id,
    message_id,
    user_id,
    delivered_at,
    read_at
  )
  select
    message.conversation_id,
    message.id,
    actor_id,
    now(),
    case
      when mark_as_read and settings.read_receipts_enabled then now()
      else null
    end
  from public.messages as message
  join public.user_settings as settings on settings.user_id = actor_id
  where message.id = any(requested_message_ids)
  on conflict (message_id, user_id) do update
  set delivered_at = coalesce(message_receipts.delivered_at, excluded.delivered_at),
      read_at = case
        when mark_as_read and exists (
          select 1
          from public.user_settings as current_settings
          where current_settings.user_id = actor_id
            and current_settings.read_receipts_enabled
        )
        then coalesce(public.message_receipts.read_at, excluded.read_at)
        else public.message_receipts.read_at
      end;

  if mark_as_read then
    update public.conversation_members as member
    set last_read_at = now()
    where member.user_id = actor_id
      and member.left_at is null
      and member.conversation_id in (
        select message.conversation_id
        from public.messages as message
        where message.id = any(requested_message_ids)
      );
  end if;
end;
$$;

create function public.list_my_conversations()
returns table (
  conversation_id uuid,
  conversation_type text,
  title text,
  updated_at timestamptz,
  other_user_id uuid,
  other_display_name text,
  other_chatter_tag text,
  other_avatar_path text,
  last_message_id uuid,
  last_message_body text,
  last_message_sender_id uuid,
  last_message_created_at timestamptz,
  unread_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    conversation.id,
    conversation.type,
    conversation.title,
    conversation.updated_at,
    peer.id,
    peer.display_name,
    peer.chatter_tag,
    case
      when peer_settings.profile_photo_visibility = 'everyone'
        or peer_settings.profile_photo_visibility = 'contacts'
      then peer.avatar_path
      else null
    end,
    latest.id,
    case when latest.deleted_at is null then latest.body else null end,
    latest.sender_id,
    latest.created_at,
    (
      select count(*)
      from public.messages as unread
      where unread.conversation_id = conversation.id
        and unread.sender_id is distinct from actor.id
        and unread.deleted_at is null
        and unread.created_at > coalesce(own_member.last_read_at, own_member.joined_at)
    )
  from public.conversation_members as own_member
  join public.conversations as conversation
    on conversation.id = own_member.conversation_id
  cross join lateral (select auth.uid() as id) as actor
  left join lateral (
    select
      message.id,
      message.body,
      message.sender_id,
      message.created_at,
      message.deleted_at
    from public.messages as message
    where message.conversation_id = conversation.id
    order by message.created_at desc, message.id desc
    limit 1
  ) as latest on true
  left join lateral (
    select profile.id, profile.display_name, profile.chatter_tag, profile.avatar_path
    from public.conversation_members as other_member
    join public.profiles as profile on profile.id = other_member.user_id
    where other_member.conversation_id = conversation.id
      and other_member.user_id <> actor.id
      and other_member.left_at is null
    order by profile.id
    limit 1
  ) as peer on true
  left join public.user_settings as peer_settings on peer_settings.user_id = peer.id
  where own_member.user_id = actor.id
    and own_member.left_at is null
  order by coalesce(latest.created_at, conversation.created_at) desc;
$$;

create function public.list_my_contacts()
returns table (
  user_id uuid,
  display_name text,
  chatter_tag text,
  avatar_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    profile.id,
    profile.display_name,
    profile.chatter_tag,
    case
      when settings.profile_photo_visibility in ('everyone', 'contacts')
      then profile.avatar_path
      else null
    end
  from public.contacts as contact
  cross join lateral (select auth.uid() as id) as actor
  join public.profiles as profile
    on profile.id = case
      when contact.user_a_id = actor.id then contact.user_b_id
      else contact.user_a_id
    end
  join public.user_settings as settings on settings.user_id = profile.id
  where (contact.user_a_id = actor.id or contact.user_b_id = actor.id)
    and not exists (
      select 1
      from public.user_blocks as block
      where (block.blocker_id = actor.id and block.blocked_id = profile.id)
        or (block.blocked_id = actor.id and block.blocker_id = profile.id)
    )
  order by profile.chatter_tag;
$$;

create function public.list_my_contact_requests()
returns table (
  request_id uuid,
  from_user_id uuid,
  from_display_name text,
  from_chatter_tag text,
  to_user_id uuid,
  to_display_name text,
  to_chatter_tag text,
  status text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    request.id,
    sender.id,
    sender.display_name,
    sender.chatter_tag,
    recipient.id,
    recipient.display_name,
    recipient.chatter_tag,
    request.status,
    request.created_at
  from public.contact_requests as request
  cross join lateral (select auth.uid() as id) as actor
  join public.profiles as sender on sender.id = request.from_user_id
  join public.profiles as recipient on recipient.id = request.to_user_id
  where (request.from_user_id = actor.id or request.to_user_id = actor.id)
    and request.status = 'pending'
  order by request.created_at desc;
$$;

create function public.update_conversation_after_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations
  set updated_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

create trigger messages_update_conversation
  after insert on public.messages
  for each row execute function public.update_conversation_after_message();

revoke all on function public.record_message_receipts(uuid[], boolean) from public, anon;
revoke all on function public.list_my_conversations() from public, anon;
revoke all on function public.list_my_contacts() from public, anon;
revoke all on function public.list_my_contact_requests() from public, anon;
grant execute on function public.record_message_receipts(uuid[], boolean) to authenticated;
grant execute on function public.list_my_conversations() to authenticated;
grant execute on function public.list_my_contacts() to authenticated;
grant execute on function public.list_my_contact_requests() to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime'
  ) then
    execute 'create publication supabase_realtime';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_receipts'
  ) then
    execute 'alter publication supabase_realtime add table public.message_receipts';
  end if;
end;
$$;

commit;
