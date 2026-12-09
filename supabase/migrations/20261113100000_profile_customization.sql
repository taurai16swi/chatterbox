begin;

alter table public.profiles
  add column chatter_tag_updated_at timestamptz not null default now();

-- Existing users can make their first tag update after this feature ships.
update public.profiles
set chatter_tag_updated_at = now() - interval '30 days'
where chatter_tag is not null;

-- Keep the earliest account's existing name; give duplicate legacy names a
-- stable suffix before enforcing case-insensitive uniqueness.
do $$
declare
  duplicate_profile record;
  replacement_name text;
  attempt integer;
begin
  for duplicate_profile in
    select ranked.id, ranked.display_name
    from (
      select
        profile.id,
        profile.display_name,
        row_number() over (
          partition by lower(btrim(profile.display_name))
          order by profile.created_at, profile.id
        ) as duplicate_number
      from public.profiles as profile
    ) as ranked
    where ranked.duplicate_number > 1
    order by ranked.id
  loop
    replacement_name := left(btrim(duplicate_profile.display_name), 38)
      || ' · ' || duplicate_profile.id::text;
    attempt := 0;
    while exists (
      select 1
      from public.profiles as other_profile
      where other_profile.id <> duplicate_profile.id
        and lower(btrim(other_profile.display_name)) = lower(btrim(replacement_name))
    ) loop
      attempt := attempt + 1;
      replacement_name := 'user-' || duplicate_profile.id::text || '-' || attempt::text;
    end loop;

    update public.profiles
    set display_name = replacement_name
    where id = duplicate_profile.id;
  end loop;
end;
$$;

create unique index profiles_display_name_normalized_unique_idx
  on public.profiles (lower(btrim(display_name)));

create function public.enforce_profile_customization_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.chatter_tag is distinct from old.chatter_tag then
    if old.chatter_tag is not null then
      if new.chatter_tag is null then
        raise exception using
          errcode = '23514',
          message = 'CHATTER_TAG_REQUIRED';
      end if;

      if old.chatter_tag_updated_at > pg_catalog.now() - interval '30 days' then
        raise exception using
          errcode = 'P0001',
          message = 'CHATTER_TAG_COOLDOWN';
      end if;
    end if;

    new.chatter_tag_updated_at := pg_catalog.now();
  else
    -- A user cannot extend or bypass the cooldown by editing this timestamp.
    new.chatter_tag_updated_at := old.chatter_tag_updated_at;
  end if;

  return new;
end;
$$;

create trigger profiles_enforce_customization_rules
  before update on public.profiles
  for each row execute function public.enforce_profile_customization_rules();

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_name text;
  candidate_name text;
  attempt integer := 0;
begin
  requested_name := pg_catalog.btrim(
    pg_catalog.left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80)
  );
  if requested_name = '' then
    requested_name := 'New user';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(pg_catalog.lower(requested_name), 0)
  );
  candidate_name := requested_name;
  while exists (
    select 1
    from public.profiles as profile
    where pg_catalog.lower(pg_catalog.btrim(profile.display_name))
      = pg_catalog.lower(pg_catalog.btrim(candidate_name))
  ) loop
    attempt := attempt + 1;
    candidate_name := 'user-' || new.id::text || '-' || attempt::text;
  end loop;

  insert into public.profiles (id, display_name)
  values (new.id, candidate_name);

  insert into public.user_settings (user_id)
  values (new.id);

  return new;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos',
  'profile-photos',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "users upload their own profile photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "users remove their own profile photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
