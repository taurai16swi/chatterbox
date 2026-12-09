begin;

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
