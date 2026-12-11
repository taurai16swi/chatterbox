begin;

alter table public.posts add column archived_at timestamptz;
grant update (caption, article_title, article_body, article_links, archived_at, media_path, media_mime_type, media_size) on public.posts to authenticated;

alter table public.posts drop constraint posts_content_matches_type;
alter table public.posts add constraint posts_content_matches_type check (
  (post_type = 'article'
    and article_title is not null and pg_catalog.char_length(article_title) between 1 and 180
    and article_body is not null and pg_catalog.char_length(article_body) between 1 and 20000
    and public.is_valid_article_links(article_links)
    and (
      (media_path is null and media_mime_type is null and media_size is null)
      or (
        (media_path = user_id::text || '/' || id::text || '/media'
          or media_path ~ ('^' || user_id::text || '/' || id::text || '/media-[0-9a-f-]{36}$'))
        and media_mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif')
        and media_size between 1 and 52428800
      )
    ))
  or
  (post_type in ('post', 'reel')
    and (media_path = user_id::text || '/' || id::text || '/media'
      or media_path ~ ('^' || user_id::text || '/' || id::text || '/media-[0-9a-f-]{36}$'))
    and media_mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm')
    and media_size between 1 and 52428800
    and article_title is null and article_body is null
    and pg_catalog.cardinality(article_links) = 0)
);

drop policy "authors upload post media" on storage.objects;
create policy "authors upload post media" on storage.objects for insert to authenticated
  with check (bucket_id = 'user-posts' and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and (storage.filename(name) = 'media' or storage.filename(name) ~ '^media-[0-9a-f-]{36}$')
    and pg_catalog.array_length(storage.foldername(name), 1) = 2);

create or replace function public.can_view_post(target_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.posts post
    where post.id = target_post_id
      and (post.archived_at is null or post.user_id = (select auth.uid()))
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

create table public.channels (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (pg_catalog.char_length(name) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,49}$'),
  description text not null default '' check (pg_catalog.char_length(description) <= 500),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);
create index channels_owner_created_idx on public.channels (owner_id, created_at desc);

create table public.channel_followers (
  channel_id uuid not null references public.channels (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (channel_id, user_id)
);
create index channel_followers_user_idx on public.channel_followers (user_id, created_at desc);

create table public.channel_posts (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (pg_catalog.char_length(body) between 1 and 10000),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);
create index channel_posts_recent_idx on public.channel_posts (channel_id, created_at desc, id desc);

alter table public.channels enable row level security;
alter table public.channel_followers enable row level security;
alter table public.channel_posts enable row level security;
revoke all on public.channels, public.channel_followers, public.channel_posts from public, anon, authenticated;
grant select, insert, update, delete on public.channels to authenticated;
grant select, insert, delete on public.channel_followers to authenticated;
grant select, insert, update, delete on public.channel_posts to authenticated;

create policy "signed-in users can discover channels" on public.channels for select to authenticated using (true);
create policy "users create their own channels" on public.channels for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "owners manage their channels" on public.channels for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owners remove their channels" on public.channels for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "users see their own channel follows" on public.channel_followers for select to authenticated
  using (user_id = (select auth.uid()));
create policy "users follow channels as themselves" on public.channel_followers for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "users unfollow channels themselves" on public.channel_followers for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "signed-in users can read channel posts" on public.channel_posts for select to authenticated using (true);
create policy "channel owners publish their posts" on public.channel_posts for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.channels channel where channel.id = channel_id and channel.owner_id = (select auth.uid()))
  );
create policy "channel owners edit their posts" on public.channel_posts for update to authenticated
  using (
    author_id = (select auth.uid())
    and exists (select 1 from public.channels channel where channel.id = channel_id and channel.owner_id = (select auth.uid()))
  )
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.channels channel where channel.id = channel_id and channel.owner_id = (select auth.uid()))
  );
create policy "channel owners remove their posts" on public.channel_posts for delete to authenticated
  using (
    author_id = (select auth.uid())
    and exists (select 1 from public.channels channel where channel.id = channel_id and channel.owner_id = (select auth.uid()))
  );

commit;
