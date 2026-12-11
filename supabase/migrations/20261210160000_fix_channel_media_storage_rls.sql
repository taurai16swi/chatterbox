begin;

drop policy if exists "channel owners upload channel media" on storage.objects;
create policy "channel owners upload channel media" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'channel-media'
    and (storage.foldername(objects.name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.channels channel
      where channel.id::text = (storage.foldername(objects.name))[2]
        and channel.owner_id = (select auth.uid())
    )
  );

drop policy if exists "channel owners replace channel media" on storage.objects;
create policy "channel owners replace channel media" on storage.objects for update to authenticated
  using (
    bucket_id = 'channel-media'
    and (storage.foldername(objects.name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.channels channel
      where channel.id::text = (storage.foldername(objects.name))[2]
        and channel.owner_id = (select auth.uid())
    )
  )
  with check (
    bucket_id = 'channel-media'
    and (storage.foldername(objects.name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.channels channel
      where channel.id::text = (storage.foldername(objects.name))[2]
        and channel.owner_id = (select auth.uid())
    )
  );

commit;
