begin;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'New user'
    check (char_length(btrim(display_name)) between 1 and 80),
  chatter_tag text unique
    check (
      chatter_tag is null
      or (
        chatter_tag = lower(chatter_tag)
        and chatter_tag ~ '^[a-z0-9][a-z0-9_.-]{2,29}$'
      )
    ),
  avatar_path text,
  about text not null default '' check (char_length(about) <= 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null default 'system'
    check (theme in ('system', 'light', 'dark')),
  last_seen_visibility text not null default 'contacts'
    check (last_seen_visibility in ('everyone', 'contacts', 'nobody')),
  online_visibility text not null default 'contacts'
    check (online_visibility in ('everyone', 'contacts', 'nobody')),
  profile_photo_visibility text not null default 'everyone'
    check (profile_photo_visibility in ('everyone', 'contacts', 'nobody')),
  about_visibility text not null default 'everyone'
    check (about_visibility in ('everyone', 'contacts', 'nobody')),
  read_receipts_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_no_self check (blocker_id <> blocked_id)
);

create index user_blocks_blocked_id_idx on public.user_blocks (blocked_id);

create table public.contact_requests (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references auth.users (id) on delete cascade,
  to_user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contact_requests_no_self check (from_user_id <> to_user_id)
);

create unique index contact_requests_one_pending_direction_idx
  on public.contact_requests (from_user_id, to_user_id)
  where status = 'pending';
create index contact_requests_recipient_status_idx
  on public.contact_requests (to_user_id, status, created_at desc);
create index contact_requests_sender_status_idx
  on public.contact_requests (from_user_id, status, created_at desc);

create table public.contacts (
  user_a_id uuid not null references auth.users (id) on delete cascade,
  user_b_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a_id, user_b_id),
  constraint contacts_canonical_pair check (user_a_id < user_b_id)
);

create index contacts_user_b_id_idx on public.contacts (user_b_id, user_a_id);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('direct', 'group')),
  title text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_title_by_type check (
    (type = 'direct' and title is null)
    or (
      type = 'group'
      and title is not null
      and char_length(btrim(title)) between 1 and 80
    )
  )
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  last_read_at timestamptz,
  archived_at timestamptz,
  muted_until timestamptz,
  primary key (conversation_id, user_id)
);

create index conversation_members_user_active_idx
  on public.conversation_members (user_id, conversation_id)
  where left_at is null;

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references auth.users (id) on delete set null,
  client_message_id uuid not null,
  body text not null
    check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  constraint messages_idempotency unique (sender_id, client_message_id),
  constraint messages_conversation_id_id_unique unique (conversation_id, id)
);

create index messages_history_idx
  on public.messages (conversation_id, created_at desc, id desc);
create index messages_sender_idx on public.messages (sender_id, created_at desc);

create table public.message_receipts (
  conversation_id uuid not null,
  message_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  delivered_at timestamptz,
  read_at timestamptz,
  primary key (message_id, user_id),
  constraint message_receipts_message_conversation_fk
    foreign key (conversation_id, message_id)
    references public.messages (conversation_id, id) on delete cascade
);

create index message_receipts_user_unread_idx
  on public.message_receipts (user_id, conversation_id, message_id)
  where read_at is null;

create table public.message_reactions (
  conversation_id uuid not null,
  message_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  reaction text not null check (char_length(reaction) between 1 and 32),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, reaction),
  constraint message_reactions_message_conversation_fk
    foreign key (conversation_id, message_id)
    references public.messages (conversation_id, id) on delete cascade
);

create index message_reactions_conversation_message_idx
  on public.message_reactions (conversation_id, message_id);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_name text;
begin
  requested_name := pg_catalog.btrim(
    pg_catalog.left(
      coalesce(new.raw_user_meta_data ->> 'display_name', ''),
      80
    )
  );

  insert into public.profiles (id, display_name)
  values (
    new.id,
    case
      when requested_name = '' then 'New user'
      else requested_name
    end
  );

  insert into public.user_settings (user_id)
  values (new.id);

  return new;
end;
$$;

create trigger auth_user_create_profile
  after insert on auth.users
  for each row execute function public.create_profile_for_auth_user();

insert into public.profiles (id, display_name)
select
  user_record.id,
  coalesce(
    nullif(
      pg_catalog.btrim(
        pg_catalog.left(
          coalesce(user_record.raw_user_meta_data ->> 'display_name', ''),
          80
        )
      ),
      ''
    ),
    'New user'
  )
from auth.users as user_record
on conflict (id) do nothing;

insert into public.user_settings (user_id)
select user_record.id
from auth.users as user_record
on conflict (user_id) do nothing;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger user_settings_set_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

create trigger contact_requests_set_updated_at
  before update on public.contact_requests
  for each row execute function public.set_updated_at();

create trigger conversations_set_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

create function public.is_conversation_member(target_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversation_members as member
    where member.conversation_id = target_conversation_id
      and member.user_id = (select auth.uid())
      and member.left_at is null
  );
$$;

create function public.search_profiles(search_prefix text, result_limit integer default 20)
returns table (
  id uuid,
  display_name text,
  chatter_tag text,
  avatar_path text,
  about text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  normalized_prefix text;
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;

  if search_prefix is null or result_limit is null or result_limit not between 1 and 50 then
    raise exception using errcode = '22023', message = 'Invalid profile search';
  end if;

  normalized_prefix := pg_catalog.lower(pg_catalog.btrim(search_prefix));
  if pg_catalog.left(normalized_prefix, 1) = '@' then
    normalized_prefix := pg_catalog.substr(normalized_prefix, 2);
  end if;

  if normalized_prefix !~ '^[a-z0-9][a-z0-9_.-]{2,29}$' then
    raise exception using errcode = '22023', message = 'Invalid profile search';
  end if;

  return query
    select
      profile.id,
      profile.display_name,
      profile.chatter_tag,
      profile.avatar_path,
      profile.about
    from public.profiles as profile
    join public.user_settings as settings on settings.user_id = profile.id
    where profile.id <> actor_id
      and profile.chatter_tag like (
        pg_catalog.replace(normalized_prefix, '_', '!_') || '%'
      ) escape '!'
      and not exists (
        select 1
        from public.user_blocks as block
        where (block.blocker_id = actor_id and block.blocked_id = profile.id)
          or (block.blocked_id = actor_id and block.blocker_id = profile.id)
      )
      and (
        settings.profile_photo_visibility = 'everyone'
        or (
          settings.profile_photo_visibility = 'contacts'
          and exists (
            select 1
            from public.contacts as contact
            where contact.user_a_id = least(actor_id, profile.id)
              and contact.user_b_id = greatest(actor_id, profile.id)
          )
        )
      )
      and (
        settings.about_visibility = 'everyone'
        or (
          settings.about_visibility = 'contacts'
          and exists (
            select 1
            from public.contacts as contact
            where contact.user_a_id = least(actor_id, profile.id)
              and contact.user_b_id = greatest(actor_id, profile.id)
          )
        )
      )
    order by profile.chatter_tag
    limit result_limit;
end;
$$;

create function public.user_allows_read_receipts(target_user_id uuid, target_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_settings as settings
    join public.message_receipts as receipt
      on receipt.user_id = settings.user_id
      and receipt.message_id = target_message_id
    join public.messages as message
      on message.id = receipt.message_id
    where settings.user_id = target_user_id
      and settings.read_receipts_enabled
      and message.sender_id = (select auth.uid())
      and target_user_id <> (select auth.uid())
  );
$$;

create function public.create_conversation(
  requested_type text,
  requested_title text,
  requested_member_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  member_count integer;
  new_conversation_id uuid;
  other_member_id uuid;
  ordered_user_ids uuid[];
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;

  if requested_type is null or requested_type not in ('direct', 'group') then
    raise exception using errcode = '22023', message = 'Unsupported conversation type';
  end if;

  if requested_member_ids is null
    or pg_catalog.cardinality(requested_member_ids) < 1
    or pg_catalog.cardinality(requested_member_ids) > 49
    or pg_catalog.array_position(requested_member_ids, null) is not null
    or pg_catalog.cardinality(requested_member_ids) <> (
      select pg_catalog.count(distinct requested_member_id)
      from pg_catalog.unnest(requested_member_ids) as requested(requested_member_id)
    )
    or actor_id = any(requested_member_ids)
  then
    raise exception using errcode = '22023', message = 'Invalid conversation members';
  end if;

  select pg_catalog.count(*)::integer
    into member_count
  from public.profiles as profile
  where profile.id = any(requested_member_ids);

  if member_count <> pg_catalog.cardinality(requested_member_ids) then
    raise exception using errcode = '22023', message = 'Unknown conversation member';
  end if;

  if exists (
    select 1
    from public.user_blocks as block
    where (block.blocker_id = actor_id and block.blocked_id = any(requested_member_ids))
      or (block.blocked_id = actor_id and block.blocker_id = any(requested_member_ids))
  ) then
    raise exception using errcode = '42501', message = 'A conversation member is unavailable';
  end if;

  if exists (
    select 1
    from pg_catalog.unnest(requested_member_ids) as requested(user_id)
    where not exists (
      select 1
      from public.contacts as contact
      where contact.user_a_id = least(actor_id, requested.user_id)
        and contact.user_b_id = greatest(actor_id, requested.user_id)
    )
  ) then
    raise exception using errcode = '42501', message = 'Conversation members must be contacts';
  end if;

  if requested_type = 'direct' then
    if pg_catalog.cardinality(requested_member_ids) <> 1
      or requested_title is not null
    then
      raise exception using errcode = '22023', message = 'Invalid direct conversation';
    end if;

    other_member_id := requested_member_ids[1];
    ordered_user_ids := array[actor_id, other_member_id]::uuid[];
    select pg_catalog.array_agg(users.user_id order by users.user_id)
      into ordered_user_ids
    from pg_catalog.unnest(ordered_user_ids) as users(user_id);

    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        'direct:' || ordered_user_ids[1]::text || ':' || ordered_user_ids[2]::text,
        0
      )
    );

    select conversation.id
      into new_conversation_id
    from public.conversations as conversation
    join public.conversation_members as first_member
      on first_member.conversation_id = conversation.id
      and first_member.user_id = actor_id
      and first_member.left_at is null
    join public.conversation_members as second_member
      on second_member.conversation_id = conversation.id
      and second_member.user_id = other_member_id
      and second_member.left_at is null
    where conversation.type = 'direct'
      and (
        select pg_catalog.count(*)
        from public.conversation_members as active_member
        where active_member.conversation_id = conversation.id
          and active_member.left_at is null
      ) = 2
    limit 1;

    if new_conversation_id is not null then
      return new_conversation_id;
    end if;
  elsif requested_title is null
    or pg_catalog.char_length(pg_catalog.btrim(requested_title)) not between 1 and 80
  then
    raise exception using errcode = '22023', message = 'A valid group title is required';
  end if;

  insert into public.conversations (type, title, created_by)
  values (requested_type, requested_title, actor_id)
  returning id into new_conversation_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  select
    new_conversation_id,
    requested.user_id,
    case
      when requested.user_id = actor_id and requested_type = 'group' then 'owner'
      else 'member'
    end
  from pg_catalog.unnest(array_append(requested_member_ids, actor_id))
    as requested(user_id);

  return new_conversation_id;
end;
$$;

create function public.guard_contact_request_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
    or old.to_user_id <> (select auth.uid())
    or old.status <> 'pending'
    or new.id <> old.id
    or new.from_user_id <> old.from_user_id
    or new.to_user_id <> old.to_user_id
    or new.created_at <> old.created_at
    or new.status not in ('accepted', 'declined')
  then
    raise exception using errcode = '42501', message = 'Contact request update is not allowed';
  end if;

  if new.status = 'accepted' and exists (
    select 1
    from public.user_blocks as block
    where (block.blocker_id = old.from_user_id and block.blocked_id = old.to_user_id)
      or (block.blocker_id = old.to_user_id and block.blocked_id = old.from_user_id)
  ) then
    raise exception using errcode = '42501', message = 'Contact request cannot be accepted';
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create function public.add_contacts_for_accepted_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status = 'accepted' then
    insert into public.contacts (user_a_id, user_b_id)
    values (
      least(new.from_user_id, new.to_user_id),
      greatest(new.from_user_id, new.to_user_id)
    )
    on conflict (user_a_id, user_b_id) do nothing;
  end if;

  return new;
end;
$$;

create function public.guard_message_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id
    or new.conversation_id <> old.conversation_id
    or new.sender_id <> old.sender_id
    or new.client_message_id <> old.client_message_id
    or new.created_at <> old.created_at
    or old.deleted_at is not null
    or (
      new.body is distinct from old.body
      and old.created_at < pg_catalog.now() - interval '15 minutes'
    )
    or (new.deleted_at is distinct from old.deleted_at and new.deleted_at is null)
  then
    raise exception using errcode = '42501', message = 'Message update is not allowed';
  end if;

  if new.body is distinct from old.body then
    new.edited_at := pg_catalog.now();
  else
    new.edited_at := old.edited_at;
  end if;

  return new;
end;
$$;

create function public.prepare_message_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := pg_catalog.now();
  new.edited_at := null;
  new.deleted_at := null;
  return new;
end;
$$;

create function public.guard_message_receipt_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.conversation_id <> old.conversation_id
    or new.message_id <> old.message_id
    or new.user_id <> old.user_id
    or (old.delivered_at is not null and new.delivered_at is distinct from old.delivered_at)
    or (old.read_at is not null and new.read_at is distinct from old.read_at)
  then
    raise exception using errcode = '42501', message = 'Receipt update is not allowed';
  end if;

  if old.delivered_at is null and new.delivered_at is not null then
    new.delivered_at := pg_catalog.now();
  end if;
  if old.read_at is null and new.read_at is not null then
    new.read_at := pg_catalog.now();
    if new.delivered_at is null then
      new.delivered_at := new.read_at;
    end if;
  end if;

  return new;
end;
$$;

create function public.prepare_contact_request_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.status := 'pending';
  new.created_at := pg_catalog.now();
  new.updated_at := new.created_at;
  return new;
end;
$$;

create function public.prepare_message_receipt_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.delivered_at := null;
  new.read_at := null;
  return new;
end;
$$;

create trigger contact_requests_prepare_insert
  before insert on public.contact_requests
  for each row execute function public.prepare_contact_request_insert();

create trigger contact_requests_guard_update
  before update on public.contact_requests
  for each row execute function public.guard_contact_request_update();

create trigger contact_requests_add_contacts
  after update on public.contact_requests
  for each row execute function public.add_contacts_for_accepted_request();

create trigger messages_guard_update
  before update on public.messages
  for each row execute function public.guard_message_update();

create trigger messages_prepare_insert
  before insert on public.messages
  for each row execute function public.prepare_message_insert();

create trigger message_receipts_prepare_insert
  before insert on public.message_receipts
  for each row execute function public.prepare_message_receipt_insert();

create trigger message_receipts_guard_update
  before update on public.message_receipts
  for each row execute function public.guard_message_receipt_update();

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.user_blocks enable row level security;
alter table public.contact_requests enable row level security;
alter table public.contacts enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_receipts enable row level security;
alter table public.message_reactions enable row level security;

create policy "profiles are visible to authenticated users"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "users create their own profile"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "users update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "users read their own settings"
  on public.user_settings for select to authenticated
  using (user_id = (select auth.uid()));
create policy "users create their own settings"
  on public.user_settings for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "users update their own settings"
  on public.user_settings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "users read blocks they are part of"
  on public.user_blocks for select to authenticated
  using (blocker_id = (select auth.uid()) or blocked_id = (select auth.uid()));
create policy "users block other accounts"
  on public.user_blocks for insert to authenticated
  with check (
    blocker_id = (select auth.uid())
    and blocked_id <> (select auth.uid())
  );
create policy "users remove blocks they created"
  on public.user_blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

create policy "request participants read contact requests"
  on public.contact_requests for select to authenticated
  using (
    from_user_id = (select auth.uid())
    or to_user_id = (select auth.uid())
  );
create policy "users send unblocked contact requests"
  on public.contact_requests for insert to authenticated
  with check (
    from_user_id = (select auth.uid())
    and status = 'pending'
    and not exists (
      select 1
      from public.user_blocks as block
      where (block.blocker_id = from_user_id and block.blocked_id = to_user_id)
        or (block.blocker_id = to_user_id and block.blocked_id = from_user_id)
    )
  );
create policy "recipients accept or decline pending requests"
  on public.contact_requests for update to authenticated
  using (to_user_id = (select auth.uid()) and status = 'pending')
  with check (
    to_user_id = (select auth.uid())
    and status in ('accepted', 'declined')
  );

create policy "contact participants read their relationship"
  on public.contacts for select to authenticated
  using (
    user_a_id = (select auth.uid())
    or user_b_id = (select auth.uid())
  );
create policy "contact participants remove their relationship"
  on public.contacts for delete to authenticated
  using (
    user_a_id = (select auth.uid())
    or user_b_id = (select auth.uid())
  );

create policy "members read their conversations"
  on public.conversations for select to authenticated
  using (public.is_conversation_member(id));
create policy "members read conversation membership"
  on public.conversation_members for select to authenticated
  using (public.is_conversation_member(conversation_id));

create policy "members read conversation messages"
  on public.messages for select to authenticated
  using (public.is_conversation_member(conversation_id));
create policy "members send messages as themselves"
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
    and not exists (
      select 1
      from public.conversations as conversation
      join public.conversation_members as peer
        on peer.conversation_id = conversation.id
        and peer.user_id <> (select auth.uid())
        and peer.left_at is null
      join public.user_blocks as block
        on (
          block.blocker_id = (select auth.uid())
          and block.blocked_id = peer.user_id
        ) or (
          block.blocked_id = (select auth.uid())
          and block.blocker_id = peer.user_id
        )
      where conversation.id = messages.conversation_id
        and conversation.type = 'direct'
    )
  );
create policy "authors edit or delete recent messages"
  on public.messages for update to authenticated
  using (
    sender_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
    and deleted_at is null
    and created_at >= pg_catalog.now() - interval '15 minutes'
  )
  with check (
    sender_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  );

create policy "members read conversation receipts"
  on public.message_receipts for select to authenticated
  using (
    (
      user_id = (select auth.uid())
      or exists (
        select 1
        from public.messages as message
        where message.id = message_receipts.message_id
          and message.conversation_id = message_receipts.conversation_id
          and message.sender_id = (select auth.uid())
          and public.user_allows_read_receipts(
            message_receipts.user_id,
            message_receipts.message_id
          )
      )
    )
    and public.is_conversation_member(conversation_id)
  );
create policy "recipients create their own receipts"
  on public.message_receipts for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
    and exists (
      select 1
      from public.messages as message
      where message.id = message_receipts.message_id
        and message.conversation_id = message_receipts.conversation_id
        and message.sender_id <> (select auth.uid())
    )
  );
create policy "recipients update their own receipts"
  on public.message_receipts for update to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  )
  with check (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
    and (
      read_at is null
      or exists (
        select 1
        from public.user_settings as settings
        where settings.user_id = (select auth.uid())
          and settings.read_receipts_enabled
      )
    )
  );

create policy "members read conversation reactions"
  on public.message_reactions for select to authenticated
  using (public.is_conversation_member(conversation_id));
create policy "members add their own reactions"
  on public.message_reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
    and exists (
      select 1
      from public.messages as message
      where message.id = message_reactions.message_id
        and message.conversation_id = message_reactions.conversation_id
        and message.deleted_at is null
    )
  );
create policy "users remove their own reactions"
  on public.message_reactions for delete to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  );

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.create_profile_for_auth_user() from public, anon, authenticated;
revoke all on function public.guard_contact_request_update() from public, anon, authenticated;
revoke all on function public.add_contacts_for_accepted_request() from public, anon, authenticated;
revoke all on function public.guard_message_update() from public, anon, authenticated;
revoke all on function public.prepare_message_insert() from public, anon, authenticated;
revoke all on function public.guard_message_receipt_update() from public, anon, authenticated;
revoke all on function public.prepare_contact_request_insert() from public, anon, authenticated;
revoke all on function public.prepare_message_receipt_insert() from public, anon, authenticated;
revoke all on function public.is_conversation_member(uuid) from public, anon, authenticated;
grant execute on function public.is_conversation_member(uuid) to authenticated;
revoke all on function public.search_profiles(text, integer) from public, anon;
grant execute on function public.search_profiles(text, integer) to authenticated;
revoke all on function public.user_allows_read_receipts(uuid, uuid) from public, anon, authenticated;
grant execute on function public.user_allows_read_receipts(uuid, uuid) to authenticated;
revoke all on function public.create_conversation(text, text, uuid[]) from public, anon;
grant execute on function public.create_conversation(text, text, uuid[]) to authenticated;

revoke all on table
  public.profiles,
  public.user_settings,
  public.user_blocks,
  public.contact_requests,
  public.contacts,
  public.conversations,
  public.conversation_members,
  public.messages,
  public.message_receipts,
  public.message_reactions
from anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.user_settings to authenticated;
grant select, insert, delete on public.user_blocks to authenticated;
grant select, insert, update on public.contact_requests to authenticated;
grant select, delete on public.contacts to authenticated;
grant select on public.conversations, public.conversation_members to authenticated;
grant select, insert, update on public.messages to authenticated;
grant select, insert, update on public.message_receipts to authenticated;
grant select, insert, delete on public.message_reactions to authenticated;

commit;
