begin;

-- Uploads are private, but their owners must be able to verify an upload
-- before a post row exists. The visible-post policy continues to govern
-- access for every other user.
create policy "authors can inspect their own post uploads"
  on storage.objects for select to authenticated
  using (bucket_id = 'user-posts' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Articles are text-first posts and do not require a media object.
alter table public.posts drop constraint posts_media_path_matches_owner;
alter table public.posts drop constraint reels_are_videos;
alter table public.posts drop constraint posts_post_type_check;
alter table public.posts alter column media_path drop not null;
alter table public.posts alter column media_mime_type drop not null;
alter table public.posts alter column media_size drop not null;
alter table public.posts add column article_title text;
alter table public.posts add column article_body text;
alter table public.posts add constraint posts_post_type_check
  check (post_type in ('post', 'reel', 'article'));
alter table public.posts add constraint posts_content_matches_type check (
  (post_type = 'article'
    and media_path is null and media_mime_type is null and media_size is null
    and article_title is not null and pg_catalog.char_length(article_title) between 1 and 180
    and article_body is not null and pg_catalog.char_length(article_body) between 1 and 20000)
  or
  (post_type in ('post', 'reel')
    and media_path = user_id::text || '/' || id::text || '/media'
    and media_mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm')
    and media_size between 1 and 52428800
    and article_title is null and article_body is null)
);
alter table public.posts add constraint reels_are_videos
  check (post_type <> 'reel' or media_mime_type like 'video/%');

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (pg_catalog.char_length(body) between 1 and 2000),
  created_at timestamptz not null default pg_catalog.now()
);
create index post_comments_post_order_idx on public.post_comments (post_id, created_at, id);
alter table public.post_comments enable row level security;
revoke all on public.post_comments from public, anon, authenticated;
grant select, insert, delete on public.post_comments to authenticated;
create policy "read comments on visible posts" on public.post_comments for select to authenticated
  using (public.can_view_post(post_id));
create policy "comment on visible posts as yourself" on public.post_comments for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_post(post_id));
create policy "delete your own post comments" on public.post_comments for delete to authenticated
  using (user_id = (select auth.uid()));

create function public.list_visible_post_comment_authors(target_post_id uuid)
returns table(user_id uuid, display_name text, chatter_tag text, avatar_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct profile.id, profile.display_name, profile.chatter_tag,
    case
      when profile.id = auth.uid()
        or coalesce(settings.profile_photo_visibility, 'everyone') = 'everyone'
        or (coalesce(settings.profile_photo_visibility, 'everyone') = 'contacts' and exists (
          select 1 from public.contacts as contact
          where contact.user_a_id = least(auth.uid(), profile.id)
            and contact.user_b_id = greatest(auth.uid(), profile.id)
        ))
      then profile.avatar_path else null
    end
  from public.post_comments as comment
  join public.profiles as profile on profile.id = comment.user_id
  left join public.user_settings as settings on settings.user_id = profile.id
  where auth.uid() is not null
    and comment.post_id = target_post_id
    and public.can_view_post(target_post_id)
  order by profile.display_name, profile.id;
$$;
revoke all on function public.list_visible_post_comment_authors(uuid) from public, anon;
grant execute on function public.list_visible_post_comment_authors(uuid) to authenticated;

create function public.list_visible_post_comment_counts(requested_post_ids uuid[])
returns table(post_id uuid, comment_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select comment.post_id, pg_catalog.count(*)
  from public.post_comments as comment
  where auth.uid() is not null
    and comment.post_id = any(requested_post_ids)
    and public.can_view_post(comment.post_id)
  group by comment.post_id;
$$;
revoke all on function public.list_visible_post_comment_counts(uuid[]) from public, anon;
grant execute on function public.list_visible_post_comment_counts(uuid[]) to authenticated;

-- A group call uses one peer connection per invitee, with the host relaying media.
-- Direct conversations still have exactly one active call per chat.
alter table public.call_sessions add column conference_id uuid;
drop index public.call_sessions_one_active_per_conversation_idx;
create unique index call_sessions_one_active_direct_call_idx
  on public.call_sessions (conversation_id)
  where status in ('ringing', 'accepted') and conference_id is null;
create unique index call_sessions_one_active_group_member_idx
  on public.call_sessions (conversation_id, callee_id)
  where status in ('ringing', 'accepted') and conference_id is not null;

create function public.start_group_calls(
  target_conversation_id uuid,
  requested_callee_ids uuid[],
  requested_media_kind text,
  requested_conference_id uuid default null
)
returns setof public.call_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  active_member_count integer;
  conference_id_to_use uuid := coalesce(requested_conference_id, pg_catalog.gen_random_uuid());
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;
  if target_conversation_id is null
    or requested_media_kind is null
    or requested_media_kind not in ('audio', 'video')
    or requested_callee_ids is null
    or pg_catalog.cardinality(requested_callee_ids) < 1
    or pg_catalog.cardinality(requested_callee_ids) > 7
    or pg_catalog.cardinality(requested_callee_ids) <> (
      select pg_catalog.count(distinct invitee_id)::integer
      from pg_catalog.unnest(requested_callee_ids) as invitees(invitee_id)
    )
    or actor_id = any(requested_callee_ids)
  then
    raise exception using errcode = '22023', message = 'Choose up to seven different group members';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_conversation_id::text, 0));
  select pg_catalog.count(*)::integer into active_member_count
  from public.conversation_members as member
  join public.conversations as conversation on conversation.id = member.conversation_id
  where member.conversation_id = target_conversation_id
    and member.left_at is null
    and conversation.type = 'group';

  if active_member_count < 3
    or not public.can_send_message_in_conversation(target_conversation_id)
    or exists (
      select 1
      from pg_catalog.unnest(requested_callee_ids) as invitees(invitee_id)
      where not exists (
        select 1 from public.conversation_members as member
        where member.conversation_id = target_conversation_id
          and member.user_id = invitees.invitee_id
          and member.left_at is null
      )
    )
  then
    raise exception using errcode = '42501', message = 'Only current members of this group can join its calls';
  end if;

  if exists (
      select 1 from public.call_sessions as active_call
      where active_call.conversation_id = target_conversation_id
        and active_call.status in ('ringing', 'accepted')
        and active_call.expires_at > pg_catalog.now()
        and active_call.caller_id <> actor_id
    ) then
    raise exception using errcode = '42501', message = 'Only the group call host can add participants';
  end if;

  update public.call_sessions as old_call
  set status = 'ended', expires_at = pg_catalog.now()
  where old_call.conversation_id = target_conversation_id
    and old_call.status in ('ringing', 'accepted')
    and old_call.expires_at <= pg_catalog.now();

  if requested_conference_id is null and exists (
    select 1 from public.call_sessions as active_call
    where active_call.conversation_id = target_conversation_id
      and active_call.conference_id is not null
      and active_call.status in ('ringing', 'accepted')
      and active_call.expires_at > pg_catalog.now()
  ) then
    raise exception using errcode = '23505', message = 'There is already a group call in this chat';
  end if;
  if requested_conference_id is not null and not exists (
    select 1 from public.call_sessions as active_call
    where active_call.conference_id = requested_conference_id
      and active_call.conversation_id = target_conversation_id
      and active_call.caller_id = actor_id
      and active_call.status in ('ringing', 'accepted')
      and active_call.expires_at > pg_catalog.now()
  ) then
    raise exception using errcode = '42501', message = 'Only the group call host can add participants';
  end if;

  if (
    select pg_catalog.count(*)
    from public.call_sessions as active_call
    where active_call.conference_id = conference_id_to_use
      and active_call.status in ('ringing', 'accepted')
      and active_call.expires_at > pg_catalog.now()
  ) + pg_catalog.cardinality(requested_callee_ids) > 7 then
    raise exception using errcode = '22023', message = 'A group call can include up to seven invited members';
  end if;

  if exists (
    select 1
    from pg_catalog.unnest(requested_callee_ids) as invitees(invitee_id)
    join public.call_sessions as active_call
      on active_call.conversation_id = target_conversation_id
      and active_call.callee_id = invitees.invitee_id
      and active_call.status in ('ringing', 'accepted')
      and active_call.expires_at > pg_catalog.now()
  ) then
    raise exception using errcode = '22023', message = 'That member is already invited to the call';
  end if;

  return query
    insert into public.call_sessions (conversation_id, caller_id, callee_id, media_kind, conference_id)
    select target_conversation_id, actor_id, invitee_id, requested_media_kind, conference_id_to_use
    from pg_catalog.unnest(requested_callee_ids) as invitees(invitee_id)
    returning *;
end;
$$;
revoke all on function public.start_group_calls(uuid, uuid[], text, uuid) from public, anon;
grant execute on function public.start_group_calls(uuid, uuid[], text, uuid) to authenticated;

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'post_comments'
  ) is false then
    alter publication supabase_realtime add table public.post_comments;
  end if;
end;
$$;

commit;
