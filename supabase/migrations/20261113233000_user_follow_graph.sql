begin;

create table public.user_follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  followed_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (follower_id, followed_id),
  constraint user_follows_no_self_follow check (follower_id <> followed_id)
);

create index user_follows_followed_id_idx
  on public.user_follows (followed_id, created_at desc);

alter table public.user_follows enable row level security;
revoke all on public.user_follows from public, anon, authenticated;

create function public.get_profile_social(target_user_id uuid)
returns table (
  user_id uuid,
  display_name text,
  chatter_tag text,
  about text,
  avatar_path text,
  follower_count bigint,
  following_count bigint,
  is_following boolean
)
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
  if target_user_id is null then
    raise exception using errcode = '22023', message = 'Choose a valid profile';
  end if;
  if exists (
    select 1
    from public.user_blocks as block
    where (block.blocker_id = actor_id and block.blocked_id = target_user_id)
       or (block.blocked_id = actor_id and block.blocker_id = target_user_id)
  ) then
    raise exception using errcode = '42501', message = 'This profile is unavailable';
  end if;

  return query
    select
      profile.id,
      profile.display_name,
      profile.chatter_tag,
      case
        when profile.id = actor_id
          or coalesce(settings.about_visibility, 'everyone') = 'everyone'
          or (
            coalesce(settings.about_visibility, 'everyone') = 'contacts'
            and exists (
              select 1
              from public.contacts as contact
              where contact.user_a_id = least(actor_id, profile.id)
                and contact.user_b_id = greatest(actor_id, profile.id)
            )
          )
        then profile.about
        else ''
      end,
      case
        when profile.id = actor_id
          or coalesce(settings.profile_photo_visibility, 'everyone') = 'everyone'
          or (
            coalesce(settings.profile_photo_visibility, 'everyone') = 'contacts'
            and exists (
              select 1
              from public.contacts as contact
              where contact.user_a_id = least(actor_id, profile.id)
                and contact.user_b_id = greatest(actor_id, profile.id)
            )
          )
        then profile.avatar_path
        else null
      end,
      (
        select pg_catalog.count(*)
        from public.user_follows as follower
        where follower.followed_id = profile.id
      ),
      (
        select pg_catalog.count(*)
        from public.user_follows as following
        where following.follower_id = profile.id
      ),
      exists (
        select 1
        from public.user_follows as follow_edge
        where follow_edge.follower_id = actor_id
          and follow_edge.followed_id = profile.id
      )
    from public.profiles as profile
    left join public.user_settings as settings on settings.user_id = profile.id
    where profile.id = target_user_id;
end;
$$;

create function public.set_profile_follow(
  target_user_id uuid,
  should_follow boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;
  if target_user_id is null or target_user_id = actor_id or should_follow is null then
    raise exception using errcode = '22023', message = 'That follow action is invalid';
  end if;
  if not exists (select 1 from public.profiles as profile where profile.id = target_user_id) then
    raise exception using errcode = 'P0002', message = 'That profile is unavailable';
  end if;
  if exists (
    select 1
    from public.user_blocks as block
    where (block.blocker_id = actor_id and block.blocked_id = target_user_id)
       or (block.blocked_id = actor_id and block.blocker_id = target_user_id)
  ) then
    raise exception using errcode = '42501', message = 'That profile is unavailable';
  end if;

  if should_follow then
    insert into public.user_follows (follower_id, followed_id)
    values (actor_id, target_user_id)
    on conflict (follower_id, followed_id) do nothing;
  else
    delete from public.user_follows
    where follower_id = actor_id and followed_id = target_user_id;
  end if;
  return should_follow;
end;
$$;

revoke all on function public.get_profile_social(uuid) from public, anon;
grant execute on function public.get_profile_social(uuid) to authenticated;
revoke all on function public.set_profile_follow(uuid, boolean) from public, anon;
grant execute on function public.set_profile_follow(uuid, boolean) to authenticated;

commit;
