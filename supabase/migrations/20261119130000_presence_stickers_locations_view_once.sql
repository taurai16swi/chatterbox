begin;

alter table public.messages
  add column message_kind text not null default 'text'
    check (message_kind in ('text', 'sticker', 'location', 'view_once')),
  add column metadata jsonb not null default '{}'::jsonb
    check (pg_catalog.jsonb_typeof(metadata) = 'object');

drop policy "members send messages as themselves" on public.messages;
create policy "members send messages as themselves"
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and message_kind <> 'view_once'
    and public.can_send_message_in_conversation(conversation_id)
  );

create table public.user_presence_sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  is_active boolean not null default true,
  heartbeat_at timestamptz not null default pg_catalog.now(),
  last_seen_at timestamptz,
  primary key (user_id, session_id)
);
create index user_presence_sessions_recent_idx
  on public.user_presence_sessions (user_id, heartbeat_at desc);
alter table public.user_presence_sessions enable row level security;
revoke all on public.user_presence_sessions from public, anon, authenticated;

create table public.view_once_message_payloads (
  message_id uuid primary key references public.messages (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 4000),
  attachment_path text,
  attachment_name text,
  attachment_mime_type text,
  attachment_size integer,
  created_at timestamptz not null default pg_catalog.now(),
  constraint view_once_payload_attachment_fields check (
    (attachment_path is null and attachment_name is null and attachment_mime_type is null and attachment_size is null)
    or
    (attachment_path is not null and attachment_name is not null and attachment_mime_type is not null and attachment_size between 1 and 10485760)
  )
);
alter table public.view_once_message_payloads enable row level security;
revoke all on public.view_once_message_payloads from public, anon, authenticated;

create table public.view_once_message_receipts (
  message_id uuid not null references public.messages (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  opened_at timestamptz not null default pg_catalog.now(),
  primary key (message_id, viewer_id)
);
alter table public.view_once_message_receipts enable row level security;
create policy "users read their own view-once receipts"
  on public.view_once_message_receipts for select to authenticated
  using (viewer_id = (select auth.uid()));
revoke all on public.view_once_message_receipts from public, anon;
grant select on public.view_once_message_receipts to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'view-once-uploads', 'view-once-uploads', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'video/mp4', 'video/webm']
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "members upload their own view-once media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'view-once-uploads'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.can_send_message_in_conversation((storage.foldername(name))[1]::uuid)
  );
create policy "senders remove their own view-once media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'view-once-uploads'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_conversation_member((storage.foldername(name))[1]::uuid)
  );
-- Intentionally no SELECT policy: view-once media is signed by the server only
-- after its one-time payload has been consumed.

create function public.upsert_my_presence(requested_session_id uuid, requested_active boolean)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  observed_at timestamptz := pg_catalog.now();
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;
  if requested_session_id is null or requested_active is null then
    raise exception using errcode = '22023', message = 'Invalid presence update';
  end if;

  delete from public.user_presence_sessions session
  where session.user_id = actor_id
    and session.heartbeat_at < observed_at - interval '30 days';

  if requested_active then
    if not exists (
      select 1 from public.user_presence_sessions session
      where session.user_id = actor_id and session.session_id = requested_session_id
    ) and (
      select pg_catalog.count(*) from public.user_presence_sessions session
      where session.user_id = actor_id
        and session.is_active
        and session.heartbeat_at > observed_at - interval '90 seconds'
    ) >= 10 then
      raise exception using errcode = '22023', message = 'Too many active sessions';
    end if;

    insert into public.user_presence_sessions (user_id, session_id, is_active, heartbeat_at, last_seen_at)
    values (actor_id, requested_session_id, true, observed_at, null)
    on conflict (user_id, session_id) do update
      set is_active = true,
          heartbeat_at = excluded.heartbeat_at;
  else
    update public.user_presence_sessions session
    set is_active = false,
        heartbeat_at = observed_at,
        last_seen_at = case when session.is_active then observed_at else session.last_seen_at end
    where session.user_id = actor_id and session.session_id = requested_session_id;
  end if;

  return observed_at;
end;
$$;
revoke all on function public.upsert_my_presence(uuid, boolean) from public, anon;
grant execute on function public.upsert_my_presence(uuid, boolean) to authenticated;

create function public.list_conversation_presence(target_conversation_id uuid)
returns table (user_id uuid, presence_status text, last_seen_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;
  if not public.is_conversation_member(target_conversation_id) then
    raise exception using errcode = '42501', message = 'Conversation unavailable';
  end if;

  return query
  select
    member.user_id,
    case
      when exists (
        select 1 from public.user_blocks block
        where (block.blocker_id = actor_id and block.blocked_id = member.user_id)
          or (block.blocked_id = actor_id and block.blocker_id = member.user_id)
      ) then 'hidden'
      when settings.online_visibility = 'everyone'
        or (settings.online_visibility = 'contacts' and exists (
          select 1 from public.contacts contact
          where contact.user_a_id = least(actor_id, member.user_id)
            and contact.user_b_id = greatest(actor_id, member.user_id)
        ))
      then case when coalesce(presence.is_online, false) then 'online' else 'offline' end
      else 'hidden'
    end,
    case
      when settings.last_seen_visibility = 'everyone'
        or (settings.last_seen_visibility = 'contacts' and exists (
          select 1 from public.contacts contact
          where contact.user_a_id = least(actor_id, member.user_id)
            and contact.user_b_id = greatest(actor_id, member.user_id)
        ))
      then presence.last_seen_at
      else null
    end
  from public.conversation_members member
  left join public.user_settings settings on settings.user_id = member.user_id
  left join lateral (
    select
      coalesce(bool_or(session.is_active and session.heartbeat_at > pg_catalog.now() - interval '90 seconds'), false) as is_online,
      max(coalesce(session.last_seen_at, session.heartbeat_at)) filter (
        where not session.is_active or session.heartbeat_at <= pg_catalog.now() - interval '90 seconds'
      ) as last_seen_at
    from public.user_presence_sessions session
    where session.user_id = member.user_id
  ) presence on true
  where member.conversation_id = target_conversation_id
    and member.left_at is null
    and member.user_id <> actor_id;
end;
$$;
revoke all on function public.list_conversation_presence(uuid) from public, anon;
grant execute on function public.list_conversation_presence(uuid) to authenticated;

create function public.create_view_once_message(
  target_conversation_id uuid,
  requested_client_message_id uuid,
  requested_body text,
  requested_attachment_path text default null,
  requested_attachment_name text default null,
  requested_attachment_mime_type text default null,
  requested_attachment_size integer default null,
  requested_reply_to_message_id uuid default null,
  requested_story_reply_to_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  new_message_id uuid;
  existing_kind text;
  existing_conversation_id uuid;
  preview text;
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;
  if requested_client_message_id is null
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(requested_body, ''))) > 4000
    or (pg_catalog.btrim(coalesce(requested_body, '')) = '' and requested_attachment_path is null)
  then
    raise exception using errcode = '22023', message = 'View-once content is invalid';
  end if;
  if not public.can_send_message_in_conversation(target_conversation_id) then
    raise exception using errcode = '42501', message = 'Conversation unavailable';
  end if;
  if requested_attachment_path is not null and (
    requested_attachment_path !~ ('^' || target_conversation_id::text || '/' || actor_id::text || '/[0-9a-f-]{36}$')
    or requested_attachment_name is null
    or pg_catalog.char_length(requested_attachment_name) not between 1 and 200
    or requested_attachment_mime_type is null
    or requested_attachment_mime_type !~ '^image/(jpeg|png|webp|gif|avif)$|^video/(mp4|webm)$'
    or requested_attachment_size is null
    or requested_attachment_size not between 1 and 10485760
  ) then
    raise exception using errcode = '22023', message = 'View-once media is invalid';
  end if;
  if requested_attachment_path is null and (
    requested_attachment_name is not null
    or requested_attachment_mime_type is not null
    or requested_attachment_size is not null
  ) then
    raise exception using errcode = '22023', message = 'View-once media is invalid';
  end if;
  if requested_reply_to_message_id is not null and not exists (
    select 1 from public.messages reply
    where reply.conversation_id = target_conversation_id
      and reply.id = requested_reply_to_message_id
      and reply.deleted_at is null
  ) then
    raise exception using errcode = '22023', message = 'Reply target is unavailable';
  end if;
  if requested_story_reply_to_id is not null and not exists (
    select 1 from public.user_stories story
    join public.conversation_members member
      on member.conversation_id = target_conversation_id
      and member.user_id = story.user_id
      and member.left_at is null
    join public.conversations conversation
      on conversation.id = target_conversation_id
      and conversation.type = 'direct'
    where story.id = requested_story_reply_to_id
      and story.user_id <> actor_id
      and story.expires_at > pg_catalog.now()
  ) then
    raise exception using errcode = '22023', message = 'Status reply target is unavailable';
  end if;

  preview := case
    when requested_attachment_mime_type like 'image/%' then 'View-once image'
    when requested_attachment_mime_type like 'video/%' then 'View-once video'
    else 'View-once message'
  end;
  insert into public.messages (
    conversation_id, sender_id, client_message_id, body,
    reply_to_message_id, story_reply_to_id, message_kind, metadata
  ) values (
    target_conversation_id, actor_id, requested_client_message_id, preview,
    requested_reply_to_message_id, requested_story_reply_to_id, 'view_once', '{}'::jsonb
  )
  on conflict (sender_id, client_message_id) do nothing
  returning id into new_message_id;

  if new_message_id is null then
    select message.id, message.message_kind, message.conversation_id
      into new_message_id, existing_kind, existing_conversation_id
    from public.messages message
    where message.sender_id = actor_id
      and message.client_message_id = requested_client_message_id;
    if existing_kind is distinct from 'view_once' or existing_conversation_id is distinct from target_conversation_id then
      raise exception using errcode = '23505', message = 'Message id already used';
    end if;
    return new_message_id;
  end if;

  update public.messages message
  set expires_at = least(coalesce(message.expires_at, pg_catalog.now() + interval '7 days'), pg_catalog.now() + interval '7 days')
  where message.id = new_message_id;

  insert into public.view_once_message_payloads (
    message_id, body, attachment_path, attachment_name, attachment_mime_type, attachment_size
  ) values (
    new_message_id,
    pg_catalog.btrim(coalesce(requested_body, '')),
    requested_attachment_path,
    requested_attachment_name,
    requested_attachment_mime_type,
    requested_attachment_size
  );
  return new_message_id;
end;
$$;
revoke all on function public.create_view_once_message(uuid, uuid, text, text, text, text, integer, uuid, uuid)
  from public, anon;
grant execute on function public.create_view_once_message(uuid, uuid, text, text, text, text, integer, uuid, uuid)
  to authenticated;

create function public.open_view_once_message(target_message_id uuid)
returns table (
  message_body text,
  attachment_path text,
  attachment_name text,
  attachment_mime_type text,
  attachment_size integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  message_row public.messages%rowtype;
  payload_row public.view_once_message_payloads%rowtype;
begin
  if actor_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;
  select message.* into message_row
  from public.messages message
  where message.id = target_message_id
  for update;
  if not found
    or message_row.message_kind <> 'view_once'
    or message_row.sender_id = actor_id
    or message_row.deleted_at is not null
    or (message_row.expires_at is not null and message_row.expires_at <= pg_catalog.now())
    or not public.is_conversation_member(message_row.conversation_id)
  then
    raise exception using errcode = '42501', message = 'View-once content is unavailable';
  end if;
  if exists (
    select 1 from public.view_once_message_receipts receipt
    where receipt.message_id = target_message_id and receipt.viewer_id = actor_id
  ) then
    return;
  end if;

  select payload.* into payload_row
  from public.view_once_message_payloads payload
  where payload.message_id = target_message_id;
  if not found then return; end if;

  insert into public.view_once_message_receipts (message_id, viewer_id)
  values (target_message_id, actor_id);

  if not exists (
    select 1
    from public.conversation_members member
    where member.conversation_id = message_row.conversation_id
      and member.left_at is null
      and member.user_id <> message_row.sender_id
      and not exists (
        select 1 from public.view_once_message_receipts receipt
        where receipt.message_id = target_message_id
          and receipt.viewer_id = member.user_id
      )
  ) then
    delete from public.view_once_message_payloads payload
    where payload.message_id = target_message_id;
  end if;

  return query select
    payload_row.body,
    payload_row.attachment_path,
    payload_row.attachment_name,
    payload_row.attachment_mime_type,
    payload_row.attachment_size;
end;
$$;
revoke all on function public.open_view_once_message(uuid) from public, anon;
grant execute on function public.open_view_once_message(uuid) to authenticated;

create function public.guard_message_kind_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.message_kind is distinct from old.message_kind
    or new.metadata is distinct from old.metadata
    or (old.message_kind = 'view_once' and (
      new.body is distinct from old.body
      or new.attachment_path is distinct from old.attachment_path
      or new.attachment_name is distinct from old.attachment_name
      or new.attachment_mime_type is distinct from old.attachment_mime_type
      or new.attachment_size is distinct from old.attachment_size
    ))
  then
    raise exception using errcode = '42501', message = 'Message content type is immutable';
  end if;
  return new;
end;
$$;
create trigger messages_guard_kind_update
  before update on public.messages
  for each row execute function public.guard_message_kind_update();
revoke all on function public.guard_message_kind_update() from public, anon, authenticated;

commit;
