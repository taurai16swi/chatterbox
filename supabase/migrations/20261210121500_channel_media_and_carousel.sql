begin;

alter table public.channels
  add column avatar_path text,
  add column banner_path text;

alter table public.channel_posts
  add column image_paths text[] not null default '{}';

alter table public.channel_posts alter column body set default '';
alter table public.channel_posts drop constraint channel_posts_body_check;
alter table public.channel_posts add constraint channel_posts_body_check check (
  pg_catalog.char_length(body) <= 10000
  and (body <> '' or pg_catalog.cardinality(image_paths) > 0)
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('channel-media', 'channel-media', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "signed-in users can read channel media" on storage.objects for select to authenticated
  using (bucket_id = 'channel-media');

create policy "channel owners upload channel media" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'channel-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.channels channel
      where channel.id::text = (storage.foldername(name))[2]
        and channel.owner_id = (select auth.uid())
    )
  );

create policy "channel owners replace channel media" on storage.objects for update to authenticated
  using (
    bucket_id = 'channel-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.channels channel
      where channel.id::text = (storage.foldername(name))[2]
        and channel.owner_id = (select auth.uid())
    )
  )
  with check (
    bucket_id = 'channel-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.channels channel
      where channel.id::text = (storage.foldername(name))[2]
        and channel.owner_id = (select auth.uid())
    )
  );

create policy "channel owners remove channel media" on storage.objects for delete to authenticated
  using (
    bucket_id = 'channel-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
