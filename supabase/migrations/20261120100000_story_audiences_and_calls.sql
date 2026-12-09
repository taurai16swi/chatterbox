begin;

alter table public.user_settings
  add column story_visibility text not null default 'contacts'
    check (story_visibility in ('everyone', 'contacts', 'followers', 'following', 'nobody'));

create or replace function public.can_view_user_story(author_id uuid, story_expiration timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and story_expiration > pg_catalog.now()
    and (
      author_id = (select auth.uid())
      or (
        not exists (
          select 1
          from public.user_blocks as block
          where (block.blocker_id = (select auth.uid()) and block.blocked_id = author_id)
            or (block.blocked_id = (select auth.uid()) and block.blocker_id = author_id)
        )
        and case coalesce(
          (select settings.story_visibility
            from public.user_settings as settings
            where settings.user_id = author_id),
          'contacts'
        )
          when 'everyone' then true
          when 'contacts' then exists (
            select 1 from public.contacts as contact
            where contact.user_a_id = least((select auth.uid()), author_id)
              and contact.user_b_id = greatest((select auth.uid()), author_id)
          )
          when 'followers' then exists (
            select 1 from public.user_follows as follow_edge
            where follow_edge.follower_id = (select auth.uid())
              and follow_edge.followed_id = author_id
          )
          when 'following' then exists (
            select 1 from public.user_follows as follow_edge
            where follow_edge.follower_id = author_id
              and follow_edge.followed_id = (select auth.uid())
          )
          else false
        end
      )
    );
$$;

create or replace function public.list_visible_story_authors(requested_user_ids uuid[])
returns table (user_id uuid, display_name text, chatter_tag text, avatar_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;
  if requested_user_ids is null or pg_catalog.cardinality(requested_user_ids) > 200 then
    raise exception using errcode = '22023', message = 'Story author list is invalid';
  end if;

  return query
    select profile.id, profile.display_name, profile.chatter_tag,
      case
        when profile.id = actor_id
          or coalesce(settings.profile_photo_visibility, 'everyone') = 'everyone'
          or (
            coalesce(settings.profile_photo_visibility, 'everyone') = 'contacts'
            and exists (
              select 1 from public.contacts as contact
              where contact.user_a_id = least(actor_id, profile.id)
                and contact.user_b_id = greatest(actor_id, profile.id)
            )
          )
        then profile.avatar_path
        else null
      end
    from public.profiles as profile
    left join public.user_settings as settings on settings.user_id = profile.id
    where profile.id = any(requested_user_ids)
      and exists (
        select 1 from public.user_stories as story
        where story.user_id = profile.id
          and story.expires_at > pg_catalog.now()
          and public.can_view_user_story(story.user_id, story.expires_at)
      )
    order by profile.display_name;
end;
$$;
revoke all on function public.list_visible_story_authors(uuid[]) from public, anon;
grant execute on function public.list_visible_story_authors(uuid[]) to authenticated;

create table public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  caller_id uuid not null references auth.users (id) on delete cascade,
  callee_id uuid not null references auth.users (id) on delete cascade,
  media_kind text not null check (media_kind in ('audio', 'video')),
  status text not null default 'ringing' check (status in ('ringing', 'accepted', 'declined', 'ended')),
  created_at timestamptz not null default pg_catalog.now(),
  accepted_at timestamptz,
  expires_at timestamptz not null default (pg_catalog.now() + interval '45 seconds'),
  constraint call_sessions_distinct_participants check (caller_id <> callee_id)
);
create unique index call_sessions_one_active_per_conversation_idx
  on public.call_sessions (conversation_id)
  where status in ('ringing', 'accepted');
create index call_sessions_callee_active_idx
  on public.call_sessions (callee_id, created_at desc)
  where status = 'ringing';
create index call_sessions_caller_active_idx
  on public.call_sessions (caller_id, created_at desc)
  where status in ('ringing', 'accepted');

create table public.call_signals (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.call_sessions (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  signal_type text not null check (signal_type in ('offer', 'answer', 'candidate')),
  payload jsonb not null check (
    pg_catalog.jsonb_typeof(payload) = 'object'
    and pg_catalog.octet_length(payload::text) <= 100000
  ),
  created_at timestamptz not null default pg_catalog.now()
);
create index call_signals_call_order_idx on public.call_signals (call_id, created_at, id);

create function public.can_access_call(target_call_id uuid)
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
        and (
          (call.expires_at > pg_catalog.now() and call.status in ('ringing', 'accepted'))
          or (call.status in ('declined', 'ended') and call.expires_at > pg_catalog.now() - interval '2 minutes')
        )
        and (call.caller_id = (select auth.uid()) or call.callee_id = (select auth.uid()))
        and public.can_send_message_in_conversation(call.conversation_id)
    );
$$;
revoke all on function public.can_access_call(uuid) from public, anon;
grant execute on function public.can_access_call(uuid) to authenticated;

create function public.start_direct_call(target_conversation_id uuid, requested_media_kind text)
returns public.call_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  peer_id uuid;
  created_call public.call_sessions%rowtype;
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;
  if target_conversation_id is null or requested_media_kind is null or requested_media_kind not in ('audio', 'video') then
    raise exception using errcode = '22023', message = 'Choose a valid direct call';
  end if;

  select peer.user_id into peer_id
  from public.conversations as conversation
  join public.conversation_members as actor
    on actor.conversation_id = conversation.id and actor.user_id = actor_id and actor.left_at is null
  join public.conversation_members as peer
    on peer.conversation_id = conversation.id and peer.user_id <> actor_id and peer.left_at is null
  where conversation.id = target_conversation_id and conversation.type = 'direct';

  if peer_id is null
    or not public.can_send_message_in_conversation(target_conversation_id)
    or not exists (
      select 1 from public.contacts as contact
      where contact.user_a_id = least(actor_id, peer_id)
        and contact.user_b_id = greatest(actor_id, peer_id)
    )
  then
    raise exception using errcode = '42501', message = 'That direct conversation is unavailable';
  end if;

  update public.call_sessions as old_call
  set status = 'ended', expires_at = pg_catalog.now()
  where old_call.conversation_id = target_conversation_id
    and old_call.status in ('ringing', 'accepted')
    and old_call.expires_at <= pg_catalog.now();
  delete from public.call_signals as old_signal
  using public.call_sessions as old_call
  where old_signal.call_id = old_call.id
    and old_call.conversation_id = target_conversation_id
    and old_call.status in ('ended', 'declined')
    and old_call.expires_at <= pg_catalog.now() - interval '1 day';
  delete from public.call_sessions as old_call
  where old_call.conversation_id = target_conversation_id
    and old_call.status in ('ended', 'declined')
    and old_call.expires_at <= pg_catalog.now() - interval '1 day';

  insert into public.call_sessions (conversation_id, caller_id, callee_id, media_kind)
  values (target_conversation_id, actor_id, peer_id, requested_media_kind)
  returning * into created_call;
  return created_call;
end;
$$;
revoke all on function public.start_direct_call(uuid, text) from public, anon;
grant execute on function public.start_direct_call(uuid, text) to authenticated;

create function public.respond_to_call(target_call_id uuid, requested_action text)
returns public.call_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  call_row public.call_sessions%rowtype;
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;
  if target_call_id is null or requested_action is null or requested_action not in ('accept', 'decline', 'end') then
    raise exception using errcode = '22023', message = 'Choose a valid call action';
  end if;

  select * into call_row from public.call_sessions as call
  where call.id = target_call_id
    and (call.caller_id = actor_id or call.callee_id = actor_id)
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'Call is unavailable';
  end if;

  if requested_action = 'accept' then
    if actor_id <> call_row.callee_id or call_row.status <> 'ringing'
      or call_row.expires_at <= pg_catalog.now()
      or not public.can_send_message_in_conversation(call_row.conversation_id)
    then
      raise exception using errcode = '42501', message = 'Call is no longer available';
    end if;
    update public.call_sessions set status = 'accepted', accepted_at = pg_catalog.now(),
      expires_at = pg_catalog.now() + interval '2 hours'
    where id = target_call_id returning * into call_row;
  elsif requested_action = 'decline' then
    if actor_id <> call_row.callee_id or call_row.status <> 'ringing' then
      raise exception using errcode = '42501', message = 'Call is no longer available';
    end if;
    update public.call_sessions set status = 'declined', expires_at = pg_catalog.now()
    where id = target_call_id returning * into call_row;
    delete from public.call_signals where call_id = target_call_id;
  else
    if call_row.status not in ('ringing', 'accepted') then
      raise exception using errcode = '42501', message = 'Call is no longer available';
    end if;
    update public.call_sessions set status = 'ended', expires_at = pg_catalog.now()
    where id = target_call_id returning * into call_row;
    delete from public.call_signals where call_id = target_call_id;
  end if;

  return call_row;
end;
$$;
revoke all on function public.respond_to_call(uuid, text) from public, anon;
grant execute on function public.respond_to_call(uuid, text) to authenticated;

alter table public.call_sessions enable row level security;
alter table public.call_signals enable row level security;
revoke all on public.call_sessions, public.call_signals from public, anon, authenticated;
grant select on public.call_sessions, public.call_signals to authenticated;
grant insert on public.call_signals to authenticated;

create policy "participants read active direct calls"
  on public.call_sessions for select to authenticated
  using (public.can_access_call(id));

create policy "participants read active call signals"
  on public.call_signals for select to authenticated
  using (public.can_access_call(call_id));
create policy "participants send valid active call signals"
  on public.call_signals for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.can_access_call(call_id)
    and exists (
      select 1 from public.call_sessions as call
      where call.id = call_id
        and call.expires_at > pg_catalog.now()
        and (
          (signal_type = 'offer' and call.status in ('ringing', 'accepted') and call.caller_id = (select auth.uid()))
          or (signal_type = 'answer' and call.status = 'accepted' and call.callee_id = (select auth.uid()))
          or (signal_type = 'candidate' and call.status in ('ringing', 'accepted'))
        )
    )
  );

alter publication supabase_realtime add table public.call_sessions, public.call_signals;

commit;
