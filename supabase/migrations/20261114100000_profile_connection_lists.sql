begin;

create function public.can_view_profile_connections(target_user_id uuid)
returns boolean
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
  if not exists (select 1 from public.profiles as profile where profile.id = target_user_id) then
    raise exception using errcode = 'P0002', message = 'Profile unavailable';
  end if;
  if exists (
    select 1
    from public.user_blocks as block
    where (block.blocker_id = actor_id and block.blocked_id = target_user_id)
       or (block.blocked_id = actor_id and block.blocker_id = target_user_id)
  ) then
    raise exception using errcode = '42501', message = 'Profile unavailable';
  end if;

  return actor_id = target_user_id or exists (
    select 1
    from public.user_follows as follow_edge
    where (follow_edge.follower_id = actor_id and follow_edge.followed_id = target_user_id)
       or (follow_edge.follower_id = target_user_id and follow_edge.followed_id = actor_id)
  );
end;
$$;

create function public.list_profile_connections(
  target_user_id uuid,
  list_type text,
  requested_limit integer default 31,
  requested_offset integer default 0
)
returns table (
  user_id uuid,
  display_name text,
  chatter_tag text,
  avatar_path text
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
  if target_user_id is null
     or list_type is null
     or list_type not in ('followers', 'following')
     or requested_limit is null
     or requested_limit not between 1 and 51
     or requested_offset is null
     or requested_offset not between 0 and 1000000 then
    raise exception using errcode = '22023', message = 'Invalid profile connection list';
  end if;
  if not public.can_view_profile_connections(target_user_id) then
    raise exception using errcode = '42501', message = 'An accepted follow connection is required';
  end if;

  return query
    select
      connection.id,
      connection.display_name,
      connection.chatter_tag,
      case
        when coalesce(settings.profile_photo_visibility, 'everyone') = 'everyone'
          or (
            coalesce(settings.profile_photo_visibility, 'everyone') = 'contacts'
            and exists (
              select 1
              from public.contacts as contact
              where contact.user_a_id = least(actor_id, connection.id)
                and contact.user_b_id = greatest(actor_id, connection.id)
            )
          )
        then connection.avatar_path
        else null
      end
    from public.user_follows as follow_edge
    join public.profiles as connection
      on connection.id = case
        when list_type = 'followers' then follow_edge.follower_id
        else follow_edge.followed_id
      end
    left join public.user_settings as settings on settings.user_id = connection.id
    where (
        (list_type = 'followers' and follow_edge.followed_id = target_user_id)
        or (list_type = 'following' and follow_edge.follower_id = target_user_id)
      )
      and not exists (
        select 1
        from public.user_blocks as block
        where (block.blocker_id = actor_id and block.blocked_id = connection.id)
           or (block.blocked_id = actor_id and block.blocker_id = connection.id)
           or (block.blocker_id = target_user_id and block.blocked_id = connection.id)
           or (block.blocked_id = target_user_id and block.blocker_id = connection.id)
      )
    order by follow_edge.created_at desc, connection.id desc
    offset requested_offset
    limit requested_limit;
end;
$$;

revoke all on function public.can_view_profile_connections(uuid) from public, anon;
grant execute on function public.can_view_profile_connections(uuid) to authenticated;
revoke all on function public.list_profile_connections(uuid, text, integer, integer) from public, anon;
grant execute on function public.list_profile_connections(uuid, text, integer, integer) to authenticated;

commit;