begin;

alter table public.message_reactions
  add column removed_at timestamptz;

create function public.guard_message_reaction_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.conversation_id is distinct from old.conversation_id
    or new.message_id is distinct from old.message_id
    or new.user_id is distinct from old.user_id
    or new.user_id is distinct from (select auth.uid())
    or new.reaction is distinct from old.reaction
    or new.created_at is distinct from old.created_at
  then
    raise exception using errcode = '42501', message = 'Reaction update is not allowed';
  end if;

  if new.removed_at is distinct from old.removed_at and new.removed_at is not null then
    new.removed_at := pg_catalog.now();
  end if;
  return new;
end;
$$;

create trigger message_reactions_guard_update
  before update on public.message_reactions
  for each row execute function public.guard_message_reaction_update();

create policy "users update their own reactions"
  on public.message_reactions for update to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  )
  with check (
    user_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
    and (
      removed_at is not null
      or exists (
        select 1
        from public.messages as message
        where message.id = message_reactions.message_id
          and message.conversation_id = message_reactions.conversation_id
          and message.deleted_at is null
      )
    )
  );

drop policy "users remove their own reactions" on public.message_reactions;
revoke delete on public.message_reactions from authenticated;
grant update on public.message_reactions to authenticated;
revoke all on function public.guard_message_reaction_update() from public, anon, authenticated;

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

do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_reactions'
  ) then
    execute 'alter publication supabase_realtime add table public.message_reactions';
  end if;
end;
$$;

commit;
