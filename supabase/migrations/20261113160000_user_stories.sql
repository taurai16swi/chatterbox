begin;

create table public.user_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  caption text not null default '' check (char_length(caption) <= 280),
  media_path text,
  media_mime_type text,
  media_size integer,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint user_stories_content_check check (
    (media_path is null and media_mime_type is null and media_size is null and char_length(btrim(caption)) > 0)
    or (
      media_path = user_id::text || '/' || id::text || '/media'
      and media_mime_type is not null
      and media_mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm')
      and media_size is not null
      and media_size between 1 and 10485760
    )
  )
);

create index user_stories_active_author_idx
  on public.user_stories (user_id, expires_at desc, created_at desc);
create index user_stories_active_expiration_idx
  on public.user_stories (expires_at desc, created_at desc);

create function public.prepare_user_story_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or new.user_id is distinct from (select auth.uid()) then
    raise exception using errcode = '42501', message = 'Story author is not allowed';
  end if;

  new.caption := pg_catalog.btrim(pg_catalog.coalesce(new.caption, ''));
  new.created_at := pg_catalog.now();
  new.expires_at := new.created_at + interval '24 hours';
  return new;
end;
$$;

create trigger user_stories_prepare_insert
  before insert on public.user_stories
  for each row execute function public.prepare_user_story_insert();

create function public.can_view_user_story(author_id uuid, story_expiration timestamptz)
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
        exists (
          select 1
          from public.contacts as contact
          where contact.user_a_id = least((select auth.uid()), author_id)
            and contact.user_b_id = greatest((select auth.uid()), author_id)
        )
        and not exists (
          select 1
          from public.user_blocks as block
          where (block.blocker_id = (select auth.uid()) and block.blocked_id = author_id)
            or (block.blocked_id = (select auth.uid()) and block.blocker_id = author_id)
        )
      )
    );
$$;
revoke all on function public.can_view_user_story(uuid, timestamptz) from public, anon;
grant execute on function public.can_view_user_story(uuid, timestamptz) to authenticated;

create function public.can_view_user_story_media(object_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_stories as story
    where story.media_path = object_path
      and public.can_view_user_story(story.user_id, story.expires_at)
  );
$$;
revoke all on function public.can_view_user_story_media(text) from public, anon;
grant execute on function public.can_view_user_story_media(text) to authenticated;

alter table public.user_stories enable row level security;
revoke all on public.user_stories from public, anon, authenticated;
grant select, insert, delete on public.user_stories to authenticated;

create policy "contacts read active stories"
  on public.user_stories for select to authenticated
  using (public.can_view_user_story(user_id, expires_at));
create policy "users create their own stories"
  on public.user_stories for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "users delete their own stories"
  on public.user_stories for delete to authenticated
  using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'user-stories', 'user-stories', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm']
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "users upload their own story media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'user-stories'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and storage.filename(name) = 'media'
    and pg_catalog.array_length(storage.foldername(name), 1) = 2
  );
create policy "contacts read active story media"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'user-stories'
    and public.can_view_user_story_media(name)
  );
create policy "users delete their own story media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'user-stories'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
