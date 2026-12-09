begin;

alter table public.profiles
  add column links text[] not null default '{}';

alter table public.user_stories
  add column audience_mode text not null default 'default'
    check (audience_mode in ('default', 'everyone', 'selected'));

create table public.user_story_audience (
  story_id uuid not null references public.user_stories (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (story_id, user_id)
);
create index user_story_audience_user_idx on public.user_story_audience (user_id, story_id);
alter table public.user_story_audience enable row level security;
revoke all on public.user_story_audience from public, anon, authenticated;
grant select, insert, delete on public.user_story_audience to authenticated;
create policy "authors manage selected story viewers"
  on public.user_story_audience for all to authenticated
  using (exists (
    select 1 from public.user_stories story
    where story.id = story_id and story.user_id = (select auth.uid())
  ))
  with check (
    exists (
      select 1 from public.user_stories story
      where story.id = story_id and story.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.user_follows follow_edge
      join public.user_stories story on story.id = story_id
      where follow_edge.follower_id = user_id
        and follow_edge.followed_id = story.user_id
    )
    and not exists (
      select 1 from public.user_blocks block
      join public.user_stories story on story.id = story_id
      where (block.blocker_id = user_id and block.blocked_id = story.user_id)
         or (block.blocker_id = story.user_id and block.blocked_id = user_id)
    )
  );

create or replace function public.can_view_story_id(target_story_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.user_stories story
    where story.id = target_story_id
      and story.expires_at > pg_catalog.now()
      and (
        story.user_id = (select auth.uid())
      or (
        not exists (
          select 1 from public.user_blocks block
          where (block.blocker_id = (select auth.uid()) and block.blocked_id = story.user_id)
             or (block.blocked_id = (select auth.uid()) and block.blocker_id = story.user_id)
        )
        and case story.audience_mode
          when 'everyone' then true
          when 'selected' then exists (
            select 1 from public.user_story_audience audience
            join public.user_follows follow_edge
              on follow_edge.follower_id = audience.user_id and follow_edge.followed_id = story.user_id
            where audience.story_id = story.id and audience.user_id = (select auth.uid())
          )
          else case coalesce((
            select settings.story_visibility from public.user_settings settings
            where settings.user_id = story.user_id
          ), 'contacts')
            when 'everyone' then true
            when 'contacts' then exists (
              select 1 from public.contacts contact
              where contact.user_a_id = least((select auth.uid()), story.user_id)
                and contact.user_b_id = greatest((select auth.uid()), story.user_id)
            )
            when 'followers' then exists (
              select 1 from public.user_follows follow_edge
              where follow_edge.follower_id = (select auth.uid())
                and follow_edge.followed_id = story.user_id
            )
            when 'following' then exists (
              select 1 from public.user_follows follow_edge
              where follow_edge.follower_id = story.user_id
                and follow_edge.followed_id = (select auth.uid())
            )
            else false
          end
        end
      )
    )
  );
$$;
revoke all on function public.can_view_story_id(uuid) from public, anon;
grant execute on function public.can_view_story_id(uuid) to authenticated;

create or replace function public.can_view_user_story(author_id uuid, story_expiration timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_stories story
    where story.user_id = author_id and story.expires_at = story_expiration
      and public.can_view_story_id(story.id)
  );
$$;
revoke all on function public.can_view_user_story(uuid, timestamptz) from public, anon;
grant execute on function public.can_view_user_story(uuid, timestamptz) to authenticated;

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
          or (coalesce(settings.profile_photo_visibility, 'everyone') = 'contacts' and exists (
            select 1 from public.contacts contact
            where contact.user_a_id = least(actor_id, profile.id)
              and contact.user_b_id = greatest(actor_id, profile.id)
          ))
        then profile.avatar_path else null
      end
    from public.profiles profile
    left join public.user_settings settings on settings.user_id = profile.id
    where profile.id = any(requested_user_ids)
      and exists (
        select 1 from public.user_stories story
        where story.user_id = profile.id and story.expires_at > pg_catalog.now()
          and public.can_view_story_id(story.id)
      )
    order by profile.display_name;
end;
$$;
revoke all on function public.list_visible_story_authors(uuid[]) from public, anon;
grant execute on function public.list_visible_story_authors(uuid[]) to authenticated;

create or replace function public.can_view_user_story_media(object_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_stories story
    where story.media_path = object_path
      and public.can_view_story_id(story.id)
  );
$$;
revoke all on function public.can_view_user_story_media(text) from public, anon;
grant execute on function public.can_view_user_story_media(text) to authenticated;

drop policy "contacts read active stories" on public.user_stories;
create policy "read active stories for their audience"
  on public.user_stories for select to authenticated
  using (public.can_view_story_id(id));
drop policy "contacts read active story media" on storage.objects;
create policy "read active story media for its audience"
  on storage.objects for select to authenticated
  using (bucket_id = 'user-stories' and public.can_view_user_story_media(name));

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  post_type text not null check (post_type in ('post', 'reel')),
  caption text not null default '' check (char_length(caption) <= 2200),
  media_path text not null,
  media_mime_type text not null check (media_mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm')),
  media_size integer not null check (media_size between 1 and 52428800),
  audience text not null check (audience in ('everyone', 'selected')),
  hide_like_count boolean not null default false,
  created_at timestamptz not null default pg_catalog.now(),
  constraint posts_media_path_matches_owner check (media_path = user_id::text || '/' || id::text || '/media'),
  constraint reels_are_videos check (post_type <> 'reel' or media_mime_type like 'video/%')
);
create index posts_feed_created_idx on public.posts (created_at desc, id desc);
create index posts_owner_created_idx on public.posts (user_id, created_at desc);

create table public.post_audience (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (post_id, user_id)
);
create index post_audience_user_idx on public.post_audience (user_id, post_id);

create function public.can_view_post(target_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.posts post
    where post.id = target_post_id
      and (
        post.user_id = (select auth.uid())
        or (
          not exists (
            select 1 from public.user_blocks block
            where (block.blocker_id = (select auth.uid()) and block.blocked_id = post.user_id)
               or (block.blocked_id = (select auth.uid()) and block.blocker_id = post.user_id)
          )
          and (
            post.audience = 'everyone'
            or exists (
              select 1 from public.post_audience audience
              join public.user_follows follow_edge
                on follow_edge.follower_id = audience.user_id and follow_edge.followed_id = post.user_id
              where audience.post_id = post.id and audience.user_id = (select auth.uid())
            )
          )
        )
      )
  );
$$;
revoke all on function public.can_view_post(uuid) from public, anon;
grant execute on function public.can_view_post(uuid) to authenticated;

create function public.list_visible_post_authors(requested_post_ids uuid[])
returns table (user_id uuid, display_name text, chatter_tag text, avatar_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or requested_post_ids is null or pg_catalog.cardinality(requested_post_ids) > 100 then
    raise exception using errcode = '22023', message = 'Post author list is invalid';
  end if;
  return query
    select profile.id, profile.display_name, profile.chatter_tag,
      case
        when profile.id = auth.uid()
          or coalesce(settings.profile_photo_visibility, 'everyone') = 'everyone'
          or (coalesce(settings.profile_photo_visibility, 'everyone') = 'contacts' and exists (
            select 1 from public.contacts contact
            where contact.user_a_id = least(auth.uid(), profile.id)
              and contact.user_b_id = greatest(auth.uid(), profile.id)
          ))
        then profile.avatar_path else null
      end
    from public.profiles profile
    left join public.user_settings settings on settings.user_id = profile.id
    where profile.id in (
      select post.user_id from public.posts post
      where post.id = any(requested_post_ids) and public.can_view_post(post.id)
    );
end;
$$;
revoke all on function public.list_visible_post_authors(uuid[]) from public, anon;
grant execute on function public.list_visible_post_authors(uuid[]) to authenticated;

create table public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (post_id, user_id)
);
create index post_likes_post_idx on public.post_likes (post_id, created_at desc);
create table public.saved_posts (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (post_id, user_id)
);
create index saved_posts_user_idx on public.saved_posts (user_id, created_at desc);

alter table public.posts enable row level security;
alter table public.post_audience enable row level security;
alter table public.post_likes enable row level security;
alter table public.saved_posts enable row level security;
revoke all on public.posts, public.post_audience, public.post_likes, public.saved_posts from public, anon, authenticated;
grant select, insert, delete on public.posts to authenticated;
grant update (hide_like_count) on public.posts to authenticated;
grant select, insert, delete on public.post_audience to authenticated;
grant select, insert, delete on public.post_likes, public.saved_posts to authenticated;
create policy "read posts shared with you" on public.posts for select to authenticated
  using (public.can_view_post(id));
create policy "authors create posts" on public.posts for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "authors delete posts" on public.posts for delete to authenticated
  using (user_id = (select auth.uid()));
create policy "authors update post settings" on public.posts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "authors manage post audiences" on public.post_audience for all to authenticated
  using (exists (select 1 from public.posts post where post.id = post_id and post.user_id = (select auth.uid())))
  with check (
    exists (select 1 from public.posts post where post.id = post_id and post.user_id = (select auth.uid()))
    and exists (
      select 1 from public.user_follows follow_edge
      join public.posts post on post.id = post_id
      where follow_edge.follower_id = user_id and follow_edge.followed_id = post.user_id
    )
    and not exists (
      select 1 from public.user_blocks block
      join public.posts post on post.id = post_id
      where (block.blocker_id = user_id and block.blocked_id = post.user_id)
         or (block.blocker_id = post.user_id and block.blocked_id = user_id)
    )
  );
create policy "read likes on visible posts" on public.post_likes for select to authenticated
  using (
    public.can_view_post(post_id)
    and (
      user_id = (select auth.uid())
      or exists (
        select 1 from public.posts post
        where post.id = post_id
          and (post.user_id = (select auth.uid()) or not post.hide_like_count)
      )
    )
  );
create policy "like visible posts as yourself" on public.post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_post(post_id));
create policy "remove your own post likes" on public.post_likes for delete to authenticated
  using (user_id = (select auth.uid()));
create policy "read your saved visible posts" on public.saved_posts for select to authenticated
  using (user_id = (select auth.uid()) and public.can_view_post(post_id));
create policy "save visible posts" on public.saved_posts for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_post(post_id));
create policy "remove your saved posts" on public.saved_posts for delete to authenticated
  using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('user-posts', 'user-posts', false, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
create policy "authors upload post media" on storage.objects for insert to authenticated
  with check (bucket_id = 'user-posts' and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and storage.filename(name) = 'media' and pg_catalog.array_length(storage.foldername(name), 1) = 2);
create policy "read media for visible posts" on storage.objects for select to authenticated
  using (bucket_id = 'user-posts' and exists (
    select 1 from public.posts post where post.media_path = name and public.can_view_post(post.id)
  ));
create policy "authors remove post media" on storage.objects for delete to authenticated
  using (bucket_id = 'user-posts' and (storage.foldername(name))[1] = (select auth.uid())::text);

alter table public.messages drop constraint messages_message_kind_check;
alter table public.messages add constraint messages_message_kind_check
  check (message_kind in ('text', 'sticker', 'location', 'view_once', 'contact'));

create table public.conversation_typing (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  typing_until timestamptz not null,
  primary key (conversation_id, user_id)
);
alter table public.conversation_typing enable row level security;
revoke all on public.conversation_typing from public, anon, authenticated;
grant select, insert, update, delete on public.conversation_typing to authenticated;
create policy "members see typing in their chats" on public.conversation_typing for select to authenticated
  using (exists (select 1 from public.conversation_members member
    where member.conversation_id = conversation_id and member.user_id = (select auth.uid()) and member.left_at is null));
create policy "members publish their own typing" on public.conversation_typing for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.conversation_members member
    where member.conversation_id = conversation_id and member.user_id = (select auth.uid()) and member.left_at is null));
create policy "members update their own typing" on public.conversation_typing for update to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.conversation_members member
    where member.conversation_id = conversation_id and member.user_id = (select auth.uid()) and member.left_at is null))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.conversation_members member
    where member.conversation_id = conversation_id and member.user_id = (select auth.uid()) and member.left_at is null));
create policy "members clear their own typing" on public.conversation_typing for delete to authenticated
  using (user_id = (select auth.uid()));

create table public.call_history (
  id uuid not null default gen_random_uuid(),
  call_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  peer_id uuid not null references auth.users (id) on delete cascade,
  direction text not null check (direction in ('incoming', 'outgoing')),
  media_kind text not null check (media_kind in ('audio', 'video')),
  status text not null check (status in ('ended', 'declined', 'missed')),
  started_at timestamptz not null,
  accepted_at timestamptz,
  ended_at timestamptz not null,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  primary key (user_id, id),
  unique (call_id, user_id)
);
create index call_history_user_time_idx on public.call_history (user_id, started_at desc);
alter table public.call_history enable row level security;
revoke all on public.call_history from public, anon, authenticated;
grant select on public.call_history to authenticated;
create policy "users read their call history" on public.call_history for select to authenticated
  using (user_id = (select auth.uid()));

create function public.record_call_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  final_status text;
  finished_at timestamptz := pg_catalog.now();
  duration integer := 0;
begin
  if old.status not in ('ringing', 'accepted') or new.status not in ('ended', 'declined') then
    return new;
  end if;
  final_status := case when new.status = 'declined' then 'declined'
    when new.accepted_at is null then 'missed' else 'ended' end;
  if new.accepted_at is not null then
    duration := greatest(0, floor(extract(epoch from (finished_at - new.accepted_at)))::integer);
  end if;
  insert into public.call_history (call_id, user_id, peer_id, direction, media_kind, status,
    started_at, accepted_at, ended_at, duration_seconds)
  values
    (new.id, new.caller_id, new.callee_id, 'outgoing', new.media_kind, final_status, new.created_at, new.accepted_at, finished_at, duration),
    (new.id, new.callee_id, new.caller_id, 'incoming', new.media_kind, final_status, new.created_at, new.accepted_at, finished_at, duration)
  on conflict (call_id, user_id) do nothing;
  return new;
end;
$$;
create trigger call_sessions_record_history
  after update of status on public.call_sessions
  for each row execute function public.record_call_history();
revoke all on function public.record_call_history() from public, anon, authenticated;

commit;
