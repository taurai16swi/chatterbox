begin;

create table public.conversation_preferences (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  accent_color text not null default '#5B4BDB' check (
    accent_color in ('#5B4BDB', '#147D92', '#C44569', '#B56B16', '#36845B', '#455A7A')
  ),
  background text not null default 'night' check (
    background in ('plain', 'mist', 'lavender', 'sand', 'night')
  ),
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (conversation_id, user_id)
);

alter table public.conversation_preferences enable row level security;
revoke all on public.conversation_preferences from public, anon, authenticated;
grant select, insert, update on public.conversation_preferences to authenticated;

create policy "users read their own conversation appearance"
  on public.conversation_preferences for select to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  );
create policy "users create their own conversation appearance"
  on public.conversation_preferences for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  );
create policy "users update their own conversation appearance"
  on public.conversation_preferences for update to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  )
  with check (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  );

create trigger conversation_preferences_set_updated_at
  before update on public.conversation_preferences
  for each row execute function public.set_updated_at();

create policy "users read their own membership history"
  on public.conversation_members for select to authenticated
  using (user_id = (select auth.uid()));

create unique index conversation_members_one_active_owner_idx
  on public.conversation_members (conversation_id)
  where role = 'owner' and left_at is null;

create function public.update_group_title(
  target_conversation_id uuid,
  requested_title text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  normalized_title text := pg_catalog.btrim(coalesce(requested_title, ''));
  conversation_type text;
begin
  if actor_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if pg_catalog.char_length(normalized_title) not between 1 and 80 then
    raise exception using errcode = '22023', message = 'Group names must be 1 to 80 characters';
  end if;

  perform 1
    from public.conversations as conversation
    where conversation.id = target_conversation_id
    for update;

  select conversation.type into conversation_type
    from public.conversations as conversation
    join public.conversation_members as member
      on member.conversation_id = conversation.id
      and member.user_id = actor_id
      and member.left_at is null
      and member.role in ('owner', 'admin')
    where conversation.id = target_conversation_id;
  if conversation_type is distinct from 'group' then
    raise exception using errcode = '42501', message = 'Group settings are unavailable';
  end if;

  update public.conversations
    set title = normalized_title,
        updated_at = pg_catalog.now()
    where id = target_conversation_id;
  return normalized_title;
end;
$$;

create function public.add_group_members(
  target_conversation_id uuid,
  requested_member_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_role text;
  active_count integer;
  added_count integer;
begin
  if actor_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if requested_member_ids is null
    or pg_catalog.cardinality(requested_member_ids) < 1
    or pg_catalog.cardinality(requested_member_ids) > 49
    or pg_catalog.array_position(requested_member_ids, null) is not null
    or pg_catalog.cardinality(requested_member_ids) <> (
      select pg_catalog.count(distinct requested.user_id)
      from pg_catalog.unnest(requested_member_ids) as requested(user_id)
    )
    or actor_id = any(requested_member_ids)
  then
    raise exception using errcode = '22023', message = 'Choose 1 to 49 different contacts';
  end if;

  perform 1
    from public.conversations as conversation
    where conversation.id = target_conversation_id
    for update;

  select member.role into actor_role
    from public.conversation_members as member
    join public.conversations as conversation on conversation.id = member.conversation_id
    where member.conversation_id = target_conversation_id
      and member.user_id = actor_id
      and member.left_at is null
      and conversation.type = 'group';
  if actor_role is null or actor_role not in ('owner', 'admin') then
    raise exception using errcode = '42501', message = 'Only group owners and admins can add members';
  end if;

  if exists (
    select 1
    from public.conversation_members as member
    where member.conversation_id = target_conversation_id
      and member.user_id = any(requested_member_ids)
      and member.left_at is null
  ) then
    raise exception using errcode = '22023', message = 'A selected contact is already in this group';
  end if;

  select pg_catalog.count(*) into active_count
    from public.conversation_members as member
    where member.conversation_id = target_conversation_id
      and member.left_at is null;
  if active_count + pg_catalog.cardinality(requested_member_ids) > 50 then
    raise exception using errcode = '22023', message = 'Groups can have up to 50 members';
  end if;

  if exists (
    select 1
    from pg_catalog.unnest(requested_member_ids) as requested(user_id)
    where not exists (
      select 1 from public.contacts as contact
      where contact.user_a_id = least(actor_id, requested.user_id)
        and contact.user_b_id = greatest(actor_id, requested.user_id)
    )
    or exists (
      select 1
      from public.conversation_members as member
      join public.user_blocks as block
        on (block.blocker_id = member.user_id and block.blocked_id = requested.user_id)
        or (block.blocked_id = member.user_id and block.blocker_id = requested.user_id)
      where member.conversation_id = target_conversation_id
        and member.left_at is null
    )
    or exists (
      select 1
      from pg_catalog.unnest(requested_member_ids) as left_candidate(user_id)
      join pg_catalog.unnest(requested_member_ids) as right_candidate(user_id)
        on left_candidate.user_id < right_candidate.user_id
      join public.user_blocks as block
        on (block.blocker_id = left_candidate.user_id and block.blocked_id = right_candidate.user_id)
        or (block.blocked_id = left_candidate.user_id and block.blocker_id = right_candidate.user_id)
    )
  ) then
    raise exception using errcode = '42501', message = 'Members must be accepted contacts with no blocks between group members';
  end if;

  insert into public.conversation_members (conversation_id, user_id, role)
  select target_conversation_id, requested.user_id, 'member'
    from pg_catalog.unnest(requested_member_ids) as requested(user_id)
  on conflict (conversation_id, user_id)
  do update set
    role = 'member',
    joined_at = pg_catalog.now(),
    left_at = null,
    last_read_at = null,
    archived_at = null,
    muted_until = null
  where public.conversation_members.left_at is not null;

  get diagnostics added_count = row_count;
  update public.conversations
    set updated_at = pg_catalog.now()
    where id = target_conversation_id;
  return added_count;
end;
$$;

create function public.set_group_member_role(
  target_conversation_id uuid,
  target_user_id uuid,
  requested_role text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  target_role text;
begin
  if actor_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if requested_role is null or requested_role not in ('admin', 'member')
    or target_user_id is null or target_user_id = actor_id
  then
    raise exception using errcode = '22023', message = 'That group role change is invalid';
  end if;

  perform 1
    from public.conversations as conversation
    where conversation.id = target_conversation_id
    for update;

  if not exists (
    select 1
    from public.conversations as conversation
    join public.conversation_members as owner
      on owner.conversation_id = conversation.id
      and owner.user_id = actor_id
      and owner.role = 'owner'
      and owner.left_at is null
    where conversation.id = target_conversation_id
      and conversation.type = 'group'
  ) then
    raise exception using errcode = '42501', message = 'Only the group owner can change admin roles';
  end if;

  select member.role into target_role
    from public.conversation_members as member
    where member.conversation_id = target_conversation_id
      and member.user_id = target_user_id
      and member.left_at is null;
  if target_role is null or target_role = 'owner' then
    raise exception using errcode = '22023', message = 'That group member cannot be changed';
  end if;

  update public.conversation_members
    set role = requested_role
    where conversation_id = target_conversation_id
      and user_id = target_user_id;
  update public.conversations
    set updated_at = pg_catalog.now()
    where id = target_conversation_id;
  return requested_role;
end;
$$;

create function public.remove_group_member(
  target_conversation_id uuid,
  target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_role text;
  target_role text;
begin
  if actor_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if target_user_id = actor_id then
    raise exception using errcode = '22023', message = 'Use the leave-group action to remove yourself';
  end if;

  perform 1
    from public.conversations as conversation
    where conversation.id = target_conversation_id
    for update;

  select member.role into actor_role
    from public.conversation_members as member
    join public.conversations as conversation on conversation.id = member.conversation_id
    where member.conversation_id = target_conversation_id
      and member.user_id = actor_id
      and member.left_at is null
      and conversation.type = 'group';
  if actor_role is null or actor_role not in ('owner', 'admin') then
    raise exception using errcode = '42501', message = 'Only group owners and admins can remove members';
  end if;

  select member.role into target_role
    from public.conversation_members as member
    where member.conversation_id = target_conversation_id
      and member.user_id = target_user_id
      and member.left_at is null;
  if target_role is null or target_role = 'owner'
    or (actor_role = 'admin' and target_role <> 'member')
  then
    raise exception using errcode = '42501', message = 'That member cannot be removed by this role';
  end if;

  update public.conversation_members
    set left_at = pg_catalog.now(), archived_at = pg_catalog.now()
    where conversation_id = target_conversation_id
      and user_id = target_user_id;
  update public.conversations
    set updated_at = pg_catalog.now()
    where id = target_conversation_id;
end;
$$;

create function public.leave_group(target_conversation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_role text;
  next_owner_id uuid;
begin
  if actor_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;

  perform 1
    from public.conversations as conversation
    where conversation.id = target_conversation_id
    for update;

  select member.role into actor_role
    from public.conversation_members as member
    join public.conversations as conversation on conversation.id = member.conversation_id
    where member.conversation_id = target_conversation_id
      and member.user_id = actor_id
      and member.left_at is null
      and conversation.type = 'group';
  if actor_role is null then
    raise exception using errcode = '42501', message = 'You are not an active member of this group';
  end if;

  if actor_role = 'owner' then
    select member.user_id into next_owner_id
      from public.conversation_members as member
      where member.conversation_id = target_conversation_id
        and member.user_id <> actor_id
        and member.left_at is null
      order by case when member.role = 'admin' then 0 else 1 end,
        member.joined_at,
        member.user_id
      limit 1;
    if next_owner_id is null then
      raise exception using errcode = '22023', message = 'Add another member before leaving this group';
    end if;
    update public.conversation_members
      set role = 'member'
      where conversation_id = target_conversation_id
        and user_id = actor_id;
    update public.conversation_members
      set role = 'owner'
      where conversation_id = target_conversation_id
        and user_id = next_owner_id;
  end if;

  update public.conversation_members
    set left_at = pg_catalog.now(),
        archived_at = pg_catalog.now()
    where conversation_id = target_conversation_id
      and user_id = actor_id;
  update public.conversations
    set updated_at = pg_catalog.now()
    where id = target_conversation_id;
  return next_owner_id;
end;
$$;

create function public.list_group_members(target_conversation_id uuid)
returns table (
  user_id uuid,
  display_name text,
  chatter_tag text,
  role text,
  joined_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select member.user_id,
    profile.display_name,
    profile.chatter_tag,
    member.role,
    member.joined_at
  from public.conversation_members as member
  join public.profiles as profile on profile.id = member.user_id
  join public.conversations as conversation on conversation.id = member.conversation_id
  where member.conversation_id = target_conversation_id
    and member.left_at is null
    and conversation.type = 'group'
    and public.is_conversation_member(target_conversation_id)
  order by case when member.role = 'owner' then 0 when member.role = 'admin' then 1 else 2 end,
    member.joined_at,
    member.user_id;
$$;

revoke all on function public.update_group_title(uuid, text) from public, anon;
revoke all on function public.add_group_members(uuid, uuid[]) from public, anon;
revoke all on function public.set_group_member_role(uuid, uuid, text) from public, anon;
revoke all on function public.remove_group_member(uuid, uuid) from public, anon;
revoke all on function public.leave_group(uuid) from public, anon;
revoke all on function public.list_group_members(uuid) from public, anon;
grant execute on function public.update_group_title(uuid, text) to authenticated;
grant execute on function public.add_group_members(uuid, uuid[]) to authenticated;
grant execute on function public.set_group_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.list_group_members(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations'
    ) then
      alter publication supabase_realtime add table public.conversations;
    end if;
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_members'
    ) then
      alter publication supabase_realtime add table public.conversation_members;
    end if;
  end if;
end;
$$;

commit;
