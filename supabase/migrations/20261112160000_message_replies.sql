begin;

alter table public.messages
  add column reply_to_message_id uuid,
  add constraint messages_reply_target_same_conversation_fk
    foreign key (conversation_id, reply_to_message_id)
    references public.messages (conversation_id, id)
    deferrable initially deferred;

create index messages_reply_to_message_idx
  on public.messages (reply_to_message_id)
  where reply_to_message_id is not null;

create or replace function public.prepare_message_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reply_to_message_id is not null and not exists (
    select 1
    from public.messages as target
    where target.id = new.reply_to_message_id
      and target.conversation_id = new.conversation_id
      and target.deleted_at is null
  ) then
    raise exception using errcode = '22023', message = 'Reply target is unavailable';
  end if;

  new.created_at := pg_catalog.now();
  new.edited_at := null;
  new.deleted_at := null;
  return new;
end;
$$;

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

commit;
