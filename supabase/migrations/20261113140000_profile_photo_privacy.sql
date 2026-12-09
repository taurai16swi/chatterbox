begin;

update storage.buckets
set public = false
where id = 'profile-photos';

create function public.can_view_profile_photo(object_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.profiles as profile
      join public.user_settings as settings on settings.user_id = profile.id
      where profile.avatar_path = object_path
        and (
          profile.id = (select auth.uid())
          or (
            settings.profile_photo_visibility in ('everyone', 'contacts')
            and not exists (
              select 1
              from public.user_blocks as block
              where (block.blocker_id = (select auth.uid()) and block.blocked_id = profile.id)
                or (block.blocked_id = (select auth.uid()) and block.blocker_id = profile.id)
            )
            and (
              settings.profile_photo_visibility = 'everyone'
              or exists (
                select 1
                from public.contacts as contact
                where contact.user_a_id = least((select auth.uid()), profile.id)
                  and contact.user_b_id = greatest((select auth.uid()), profile.id)
              )
            )
          )
        )
    );
$$;
revoke all on function public.can_view_profile_photo(text) from public, anon;
grant execute on function public.can_view_profile_photo(text) to authenticated;

create policy "users see profile photos allowed by visibility settings"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and public.can_view_profile_photo(name)
  );

commit;
