begin;

alter table public.messages
  add column attachment_path text,
  add column attachment_name text,
  add column attachment_mime_type text,
  add column attachment_size bigint,
  add constraint messages_attachment_metadata_check check (
    (attachment_path is null
      and attachment_name is null
      and attachment_mime_type is null
      and attachment_size is null)
    or (attachment_path is not null
      and attachment_name is not null
      and char_length(attachment_name) between 1 and 200
      and attachment_mime_type is not null
      and char_length(attachment_mime_type) between 1 and 127
      and attachment_size between 1 and 10485760)
  );

create function public.validate_message_attachment_path()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.attachment_path is not null then
    if new.sender_id is null
      or new.attachment_path !~ (
        '^' || new.conversation_id::text || '/' || new.sender_id::text
        || '/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      )
    then
      raise exception using errcode = '42501', message = 'Invalid message attachment path';
    end if;
  end if;
  return new;
end;
$$;

create trigger messages_validate_attachment_path
  before insert on public.messages
  for each row execute function public.validate_message_attachment_path();

create or replace function public.guard_message_update()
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
    or new.reply_to_message_id is distinct from old.reply_to_message_id
    or new.attachment_path is distinct from old.attachment_path
    or new.attachment_name is distinct from old.attachment_name
    or new.attachment_mime_type is distinct from old.attachment_mime_type
    or new.attachment_size is distinct from old.attachment_size
    or old.deleted_at is not null
    or (
      new.body is distinct from old.body
      and old.created_at < pg_catalog.now() - interval '15 minutes'
    )
    or (
      new.deleted_at is distinct from old.deleted_at
      and old.created_at < pg_catalog.now() - interval '15 minutes'
    )
    or (new.deleted_at is distinct from old.deleted_at and new.deleted_at is null)
  then
    raise exception using errcode = '42501', message = 'Message update is not allowed';
  end if;

  if new.deleted_at is distinct from old.deleted_at then
    new.deleted_at := pg_catalog.now();
    new.body := 'Message deleted';
    new.edited_at := old.edited_at;
    return new;
  end if;

  if new.body is distinct from old.body then
    new.edited_at := pg_catalog.now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;

create table public.conversation_events (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  message_id uuid not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 500),
  location text not null default '' check (char_length(location) <= 160),
  starts_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint conversation_events_one_per_message unique (message_id),
  constraint conversation_events_message_fk
    foreign key (conversation_id, message_id)
    references public.messages (conversation_id, id) on delete cascade
);

create index conversation_events_history_idx
  on public.conversation_events (conversation_id, starts_at);

alter table public.conversation_events enable row level security;
create policy "conversation members read events"
  on public.conversation_events for select to authenticated
  using (public.is_conversation_member(conversation_id));
revoke all on public.conversation_events from public, anon, authenticated;
grant select on public.conversation_events to authenticated;

create function public.create_conversation_event(
  requested_conversation_id uuid,
  requested_client_message_id uuid,
  requested_title text,
  requested_description text,
  requested_location text,
  requested_starts_at timestamptz
)
returns public.conversation_events
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  message_id uuid;
  created_event public.conversation_events%rowtype;
begin
  if actor_id is null or not public.is_conversation_member(requested_conversation_id) then
    raise exception using errcode = '42501', message = 'Conversation is unavailable';
  end if;
  if requested_client_message_id is null
    or pg_catalog.char_length(pg_catalog.btrim(requested_title)) not between 1 and 100
    or pg_catalog.char_length(coalesce(requested_description, '')) > 500
    or pg_catalog.char_length(coalesce(requested_location, '')) > 160
    or requested_starts_at < pg_catalog.now() - interval '1 day'
    or requested_starts_at > pg_catalog.now() + interval '5 years'
  then
    raise exception using errcode = '22023', message = 'Event details are invalid';
  end if;

  insert into public.messages (
    conversation_id, sender_id, client_message_id, body
  ) values (
    requested_conversation_id,
    actor_id,
    requested_client_message_id,
    'Created an event: ' || pg_catalog.btrim(requested_title)
  ) returning id into message_id;

  insert into public.conversation_events (
    conversation_id, message_id, created_by, title, description, location, starts_at
  ) values (
    requested_conversation_id,
    message_id,
    actor_id,
    pg_catalog.btrim(requested_title),
    pg_catalog.btrim(coalesce(requested_description, '')),
    pg_catalog.btrim(coalesce(requested_location, '')),
    requested_starts_at
  ) returning * into created_event;

  return created_event;
end;
$$;
revoke all on function public.create_conversation_event(uuid, uuid, text, text, text, timestamptz)
  from public, anon;
grant execute on function public.create_conversation_event(uuid, uuid, text, text, text, timestamptz)
  to authenticated;

create table public.custom_emojis (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9][a-z0-9_]{1,31}$'),
  image_path text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  file_size integer not null check (file_size between 1 and 524288),
  created_at timestamptz not null default now(),
  constraint custom_emojis_owner_name_unique unique (owner_id, name)
);

alter table public.custom_emojis enable row level security;
create policy "authenticated users can see custom emojis"
  on public.custom_emojis for select to authenticated using (true);
create policy "users create their own custom emojis"
  on public.custom_emojis for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and image_path like owner_id::text || '/%'
  );
revoke all on public.custom_emojis from public, anon, authenticated;
grant select, insert on public.custom_emojis to authenticated;

alter table public.message_reactions
  drop constraint message_reactions_reaction_check,
  add constraint message_reactions_reaction_check check (char_length(reaction) between 1 and 40);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-uploads', 'chat-uploads', false, 10485760, null)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "conversation members upload chat attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-uploads'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_conversation_member((storage.foldername(name))[1]::uuid)
  );
create policy "conversation members read chat attachments"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-uploads'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.is_conversation_member((storage.foldername(name))[1]::uuid)
  );
create policy "users remove their own chat attachments"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'chat-uploads'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_conversation_member((storage.foldername(name))[1]::uuid)
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'custom-emojis', 'custom-emojis', true, 524288,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "users upload their own custom emojis"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'custom-emojis'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy "users list their own custom emoji files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'custom-emojis'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
