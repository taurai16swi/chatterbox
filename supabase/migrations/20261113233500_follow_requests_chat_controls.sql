begin;

create table public.user_follow_requests (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references auth.users (id) on delete cascade,
  to_user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint user_follow_requests_no_self check (from_user_id <> to_user_id)
);
create unique index user_follow_requests_one_pending_idx
  on public.user_follow_requests (from_user_id, to_user_id) where status = 'pending';
create index user_follow_requests_recipient_pending_idx
  on public.user_follow_requests (to_user_id, created_at desc) where status = 'pending';
alter table public.user_follow_requests enable row level security;
revoke all on public.user_follow_requests from public, anon, authenticated;

create or replace function public.search_profiles(search_prefix text, result_limit integer default 20)
returns table (id uuid, display_name text, chatter_tag text, avatar_path text, about text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  normalized_prefix text;
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication required'; end if;
  if search_prefix is null or result_limit is null or result_limit not between 1 and 50 then
    raise exception using errcode = '22023', message = 'Invalid profile search';
  end if;
  normalized_prefix := pg_catalog.lower(pg_catalog.btrim(search_prefix));
  if pg_catalog.left(normalized_prefix, 1) = '@' then normalized_prefix := pg_catalog.substr(normalized_prefix, 2); end if;
  if pg_catalog.char_length(normalized_prefix) < 2 or pg_catalog.char_length(normalized_prefix) > 80 then
    raise exception using errcode = '22023', message = 'Invalid profile search';
  end if;
  return query
    select profile.id, profile.display_name, profile.chatter_tag,
      case when settings.profile_photo_visibility = 'everyone' or (settings.profile_photo_visibility = 'contacts' and exists (
        select 1 from public.contacts contact
        where contact.user_a_id = least(actor_id, profile.id) and contact.user_b_id = greatest(actor_id, profile.id)
      )) then profile.avatar_path else null end,
      case
        when settings.about_visibility = 'everyone' or (settings.about_visibility = 'contacts' and exists (
          select 1 from public.contacts contact
          where contact.user_a_id = least(actor_id, profile.id) and contact.user_b_id = greatest(actor_id, profile.id)
        )) then profile.about else ''
      end
    from public.profiles profile
    join public.user_settings settings on settings.user_id = profile.id
    where profile.id <> actor_id
      and (
        profile.chatter_tag like (
          pg_catalog.replace(
            pg_catalog.replace(
              pg_catalog.replace(normalized_prefix, '!', '!!'),
              '%', '!%'
            ),
            '_', '!_'
          ) || '%'
        ) escape '!'
        or pg_catalog.left(pg_catalog.lower(profile.display_name), pg_catalog.char_length(normalized_prefix)) = normalized_prefix
      )
      and not exists (
        select 1 from public.user_blocks block
        where (block.blocker_id = actor_id and block.blocked_id = profile.id)
          or (block.blocked_id = actor_id and block.blocker_id = profile.id)
      )
    order by profile.chatter_tag
    limit result_limit;
end;
$$;

create function public.request_profile_follow(target_user_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare actor_id uuid := auth.uid(); request_id uuid;
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  if target_user_id is null or target_user_id = actor_id then raise exception using errcode = '22023', message = 'You cannot follow yourself'; end if;
  if not exists (select 1 from public.profiles p where p.id = target_user_id) then raise exception using errcode = 'P0002', message = 'Profile unavailable'; end if;
  if exists (select 1 from public.user_blocks b where (b.blocker_id = actor_id and b.blocked_id = target_user_id) or (b.blocked_id = actor_id and b.blocker_id = target_user_id)) then
    raise exception using errcode = '42501', message = 'Profile unavailable';
  end if;
  if exists (select 1 from public.user_follows f where f.follower_id = actor_id and f.followed_id = target_user_id) then return null; end if;
  insert into public.user_follow_requests (from_user_id, to_user_id) values (actor_id, target_user_id)
    on conflict (from_user_id, to_user_id) where status = 'pending' do nothing returning id into request_id;
  if request_id is null then
    select r.id into request_id from public.user_follow_requests r
    where r.from_user_id = actor_id and r.to_user_id = target_user_id and r.status = 'pending';
  end if;
  return request_id;
end;
$$;

create function public.cancel_profile_follow_request(target_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare actor_id uuid := auth.uid();
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  delete from public.user_follow_requests r where r.from_user_id = actor_id and r.to_user_id = target_user_id and r.status = 'pending';
  return found;
end;
$$;

create function public.unfollow_profile(target_user_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare actor_id uuid := auth.uid();
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  delete from public.user_follows f where f.follower_id = actor_id and f.followed_id = target_user_id;
  return found;
end;
$$;

create function public.respond_profile_follow_request(target_request_id uuid, should_accept boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  request_row public.user_follow_requests%rowtype;
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  if target_request_id is null or should_accept is null then raise exception using errcode = '22023', message = 'Invalid follow response'; end if;
  select r.* into request_row from public.user_follow_requests r
  where r.id = target_request_id and r.to_user_id = actor_id and r.status = 'pending' for update;
  if not found then raise exception using errcode = '42501', message = 'Follow request unavailable'; end if;
  if should_accept then
    if exists (select 1 from public.user_blocks b where (b.blocker_id = actor_id and b.blocked_id = request_row.from_user_id) or (b.blocked_id = actor_id and b.blocker_id = request_row.from_user_id)) then
      raise exception using errcode = '42501', message = 'Follow request unavailable';
    end if;
    insert into public.user_follows (follower_id, followed_id) values (request_row.from_user_id, actor_id)
      on conflict (follower_id, followed_id) do nothing;
  end if;
  update public.user_follow_requests set status = case when should_accept then 'accepted' else 'declined' end, updated_at = pg_catalog.now()
  where id = target_request_id;
  return case when should_accept then 'accepted' else 'declined' end;
end;
$$;

create function public.get_profile_follow_state(target_user_id uuid)
returns table (status text, request_id uuid) language plpgsql stable security definer set search_path = ''
as $$
declare actor_id uuid := auth.uid(); pending_id uuid;
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  if target_user_id is null or target_user_id = actor_id then return query select 'none'::text, null::uuid; return; end if;
  if exists (select 1 from public.user_blocks b where (b.blocker_id = actor_id and b.blocked_id = target_user_id) or (b.blocked_id = actor_id and b.blocker_id = target_user_id)) then
    raise exception using errcode = '42501', message = 'Profile unavailable';
  end if;
  if exists (select 1 from public.user_follows f where f.follower_id = actor_id and f.followed_id = target_user_id) then
    return query select 'following'::text, null::uuid; return;
  end if;
  select r.id into pending_id from public.user_follow_requests r where r.from_user_id = actor_id and r.to_user_id = target_user_id and r.status = 'pending';
  if pending_id is not null then return query select 'requested'::text, pending_id; return; end if;
  select r.id into pending_id from public.user_follow_requests r where r.from_user_id = target_user_id and r.to_user_id = actor_id and r.status = 'pending';
  if pending_id is not null then return query select 'received'::text, pending_id; return; end if;
  return query select 'none'::text, null::uuid;
end;
$$;

create function public.list_my_follow_requests()
returns table (
  request_id uuid, from_user_id uuid, from_display_name text, from_chatter_tag text,
  to_user_id uuid, to_display_name text, to_chatter_tag text, direction text, created_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select r.id, sender.id, sender.display_name, sender.chatter_tag,
    recipient.id, recipient.display_name, recipient.chatter_tag,
    case when r.to_user_id = auth.uid() then 'incoming' else 'outgoing' end, r.created_at
  from public.user_follow_requests r
  join public.profiles sender on sender.id = r.from_user_id
  join public.profiles recipient on recipient.id = r.to_user_id
  where r.status = 'pending' and (r.from_user_id = auth.uid() or r.to_user_id = auth.uid())
    and not exists (select 1 from public.user_blocks b where (b.blocker_id = auth.uid() and b.blocked_id = sender.id) or (b.blocked_id = auth.uid() and b.blocker_id = sender.id))
  order by r.created_at desc limit 100;
$$;

create function public.list_my_following()
returns table (user_id uuid) language sql stable security definer set search_path = ''
as $$
  select f.followed_id from public.user_follows f where f.follower_id = auth.uid() order by f.created_at desc limit 5000;
$$;

alter table public.conversations
  add column message_expiry_seconds integer check (message_expiry_seconds is null or message_expiry_seconds between 3600 and 31536000),
  add column incognito_mode boolean not null default false;
alter table public.conversation_members add column cleared_at timestamptz;
alter table public.messages add column expires_at timestamptz;
create index messages_expiration_idx on public.messages (expires_at) where expires_at is not null;

create function public.set_conversation_muted(target_conversation_id uuid, requested_muted boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare actor_id uuid := auth.uid();
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  if requested_muted is null then raise exception using errcode = '22023', message = 'Choose whether to mute this conversation'; end if;
  update public.conversation_members set muted_until = case when requested_muted then 'infinity'::timestamptz else null end
  where conversation_id = target_conversation_id and user_id = actor_id and left_at is null;
  if not found then raise exception using errcode = '42501', message = 'Conversation unavailable'; end if;
  return requested_muted;
end;
$$;

create function public.set_conversation_archived(target_conversation_id uuid, requested_archived boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare actor_id uuid := auth.uid();
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  if requested_archived is null then raise exception using errcode = '22023', message = 'Choose whether to archive this conversation'; end if;
  update public.conversation_members set archived_at = case when requested_archived then pg_catalog.now() else null end
  where conversation_id = target_conversation_id and user_id = actor_id and left_at is null;
  if not found then raise exception using errcode = '42501', message = 'Conversation unavailable'; end if;
  return requested_archived;
end;
$$;

create function public.clear_conversation_history(target_conversation_id uuid)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  cleared_time timestamptz := pg_catalog.now();
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  update public.conversation_members set cleared_at = cleared_time
  where conversation_id = target_conversation_id and user_id = actor_id and left_at is null;
  if not found then raise exception using errcode = '42501', message = 'Conversation unavailable'; end if;
  return cleared_time;
end;
$$;

create function public.set_conversation_message_behavior(target_conversation_id uuid, requested_expiry_seconds integer, requested_incognito_mode boolean)
returns table (message_expiry_seconds integer, incognito_mode boolean)
language plpgsql security definer set search_path = ''
as $$
declare actor_id uuid := auth.uid();
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  if requested_incognito_mode is null or (requested_expiry_seconds is not null and requested_expiry_seconds not between 3600 and 31536000) then
    raise exception using errcode = '22023', message = 'Choose an expiry between one hour and one year';
  end if;
  if not exists (select 1 from public.conversation_members m where m.conversation_id = target_conversation_id and m.user_id = actor_id and m.left_at is null) then
    raise exception using errcode = '42501', message = 'Conversation unavailable';
  end if;
  delete from public.messages where conversation_id = target_conversation_id and expires_at <= pg_catalog.now();
  update public.conversations set message_expiry_seconds = requested_expiry_seconds, incognito_mode = requested_incognito_mode
  where id = target_conversation_id;
  update public.messages m
  set expires_at = case when requested_expiry_seconds is null then null else m.created_at + pg_catalog.make_interval(secs => requested_expiry_seconds) end
  where m.conversation_id = target_conversation_id;
  delete from public.messages where conversation_id = target_conversation_id and expires_at <= pg_catalog.now();
  return query select c.message_expiry_seconds, c.incognito_mode from public.conversations c where c.id = target_conversation_id;
end;
$$;

create function public.purge_expired_chat_messages(target_conversation_id uuid)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  removed_count integer;
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  if not exists (select 1 from public.conversation_members m where m.conversation_id = target_conversation_id and m.user_id = actor_id and m.left_at is null) then
    raise exception using errcode = '42501', message = 'Conversation unavailable';
  end if;
  delete from public.messages where conversation_id = target_conversation_id and expires_at is not null and expires_at <= pg_catalog.now();
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

create function public.exit_incognito_conversation(target_conversation_id uuid)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  removed_count integer;
begin
  if actor_id is null then raise exception using errcode = '28000', message = 'Authentication is required'; end if;
  if not exists (
    select 1 from public.conversation_members m join public.conversations c on c.id = m.conversation_id
    where m.conversation_id = target_conversation_id and m.user_id = actor_id and m.left_at is null and c.incognito_mode
  ) then raise exception using errcode = '42501', message = 'Incognito mode is not active'; end if;
  delete from public.messages where conversation_id = target_conversation_id;
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

create function public.prepare_message_expiration()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare expiry_seconds integer;
begin
  select c.message_expiry_seconds into expiry_seconds from public.conversations c where c.id = new.conversation_id;
  if expiry_seconds is null then new.expires_at := null;
  else new.expires_at := new.created_at + pg_catalog.make_interval(secs => expiry_seconds);
  end if;
  return new;
end;
$$;
create trigger messages_prepare_expiration before insert on public.messages
  for each row execute function public.prepare_message_expiration();

create or replace function public.create_message_notifications()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.conversation_members
  set archived_at = null
  where conversation_id = new.conversation_id and left_at is null;
  insert into public.user_notifications (recipient_id, actor_id, notification_type, conversation_id, message_id, story_id)
  select member.user_id, new.sender_id,
    case when new.story_reply_to_id is null then 'message' else 'story_reply' end,
    new.conversation_id, new.id, new.story_reply_to_id
  from public.conversation_members member
  where member.conversation_id = new.conversation_id and member.left_at is null
    and member.user_id <> new.sender_id
    and (member.muted_until is null or member.muted_until <= pg_catalog.now())
    and (new.story_reply_to_id is null or member.user_id = (
      select story.user_id from public.user_stories story where story.id = new.story_reply_to_id
    ));
  return new;
end;
$$;
revoke all on function public.create_message_notifications() from public, anon, authenticated;

create or replace function public.list_my_conversations()
returns table (
  conversation_id uuid, conversation_type text, title text, updated_at timestamptz,
  other_user_id uuid, other_display_name text, other_chatter_tag text, other_avatar_path text,
  last_message_id uuid, last_message_body text, last_message_sender_id uuid,
  last_message_created_at timestamptz, unread_count bigint
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.type, c.title, c.updated_at, peer.id, peer.display_name, peer.chatter_tag,
    case when settings.profile_photo_visibility in ('everyone', 'contacts') then peer.avatar_path else null end,
    latest.id, case when latest.deleted_at is null then latest.body else null end, latest.sender_id, latest.created_at,
    (select pg_catalog.count(*) from public.messages u
      where u.conversation_id = c.id and u.sender_id is distinct from actor.id and u.deleted_at is null
        and (u.expires_at is null or u.expires_at > pg_catalog.now())
        and u.created_at > greatest(coalesce(own.last_read_at, own.joined_at), coalesce(own.cleared_at, own.joined_at)))
  from public.conversation_members own
  join public.conversations c on c.id = own.conversation_id
  cross join lateral (select auth.uid() as id) actor
  left join lateral (
    select m.id, m.body, m.sender_id, m.created_at, m.deleted_at from public.messages m
    where m.conversation_id = c.id and m.created_at > coalesce(own.cleared_at, own.joined_at)
      and (m.expires_at is null or m.expires_at > pg_catalog.now())
    order by m.created_at desc, m.id desc limit 1
  ) latest on true
  left join lateral (
    select p.id, p.display_name, p.chatter_tag, p.avatar_path
    from public.conversation_members other_member join public.profiles p on p.id = other_member.user_id
    where other_member.conversation_id = c.id and other_member.user_id <> actor.id and other_member.left_at is null
    order by p.id limit 1
  ) peer on true
  left join public.user_settings settings on settings.user_id = peer.id
  where own.user_id = actor.id and own.left_at is null and own.archived_at is null
  order by coalesce(latest.created_at, c.created_at) desc;
$$;

revoke all on function public.request_profile_follow(uuid) from public, anon;
grant execute on function public.request_profile_follow(uuid) to authenticated;
revoke all on function public.cancel_profile_follow_request(uuid) from public, anon;
grant execute on function public.cancel_profile_follow_request(uuid) to authenticated;
revoke all on function public.unfollow_profile(uuid) from public, anon;
grant execute on function public.unfollow_profile(uuid) to authenticated;
revoke all on function public.respond_profile_follow_request(uuid, boolean) from public, anon;
grant execute on function public.respond_profile_follow_request(uuid, boolean) to authenticated;
revoke all on function public.get_profile_follow_state(uuid) from public, anon;
grant execute on function public.get_profile_follow_state(uuid) to authenticated;
revoke all on function public.list_my_follow_requests() from public, anon;
grant execute on function public.list_my_follow_requests() to authenticated;
revoke all on function public.list_my_following() from public, anon;
grant execute on function public.list_my_following() to authenticated;
revoke all on function public.set_conversation_muted(uuid, boolean) from public, anon;
grant execute on function public.set_conversation_muted(uuid, boolean) to authenticated;
revoke all on function public.set_conversation_archived(uuid, boolean) from public, anon;
grant execute on function public.set_conversation_archived(uuid, boolean) to authenticated;
revoke all on function public.clear_conversation_history(uuid) from public, anon;
grant execute on function public.clear_conversation_history(uuid) to authenticated;
revoke all on function public.set_conversation_message_behavior(uuid, integer, boolean) from public, anon;
grant execute on function public.set_conversation_message_behavior(uuid, integer, boolean) to authenticated;
revoke all on function public.purge_expired_chat_messages(uuid) from public, anon;
grant execute on function public.purge_expired_chat_messages(uuid) to authenticated;
revoke all on function public.exit_incognito_conversation(uuid) from public, anon;
grant execute on function public.exit_incognito_conversation(uuid) to authenticated;
revoke all on function public.prepare_message_expiration() from public, anon, authenticated;
revoke all on function public.set_profile_follow(uuid, boolean) from public, anon, authenticated;
alter table public.messages replica identity full;

do $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    execute $schedule$select cron.schedule(
      'chatterbox-expire-messages',
      '* * * * *',
      'delete from public.messages where expires_at is not null and expires_at <= pg_catalog.now()'
    )$schedule$;
  end if;
end;
$$;

commit;

