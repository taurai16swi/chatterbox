begin;

create unique index kyle_messages_id_user_unique
  on public.kyle_messages (id, user_id);

alter table public.kyle_messages
  add column reply_to_message_id uuid;

alter table public.kyle_messages
  add constraint kyle_messages_reply_same_user_fkey
  foreign key (reply_to_message_id, user_id)
  references public.kyle_messages (id, user_id)
  on delete cascade;

create index kyle_messages_reply_to_idx
  on public.kyle_messages (reply_to_message_id)
  where reply_to_message_id is not null;

commit;
