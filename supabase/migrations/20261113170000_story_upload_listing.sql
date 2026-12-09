begin;

create policy "users list their own story uploads"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'user-stories'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
