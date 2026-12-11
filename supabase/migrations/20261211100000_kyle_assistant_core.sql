begin;

create table public.kyle_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ai_data_consent_at timestamptz,
  memory_enabled boolean not null default false,
  memory_notes text not null default '' check (pg_catalog.char_length(memory_notes) <= 4000),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.kyle_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'New conversation' check (pg_catalog.char_length(title) between 1 and 160),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (id, user_id)
);
create index kyle_conversations_owner_recent_idx
  on public.kyle_conversations (user_id, updated_at desc);

create table public.kyle_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (pg_catalog.char_length(content) between 1 and 12000),
  created_at timestamptz not null default pg_catalog.now(),
  foreign key (conversation_id, user_id)
    references public.kyle_conversations (id, user_id) on delete cascade
);
create index kyle_messages_conversation_time_idx
  on public.kyle_messages (conversation_id, created_at, id);

create table public.kyle_daily_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null,
  request_count integer not null default 0 check (request_count between 0 and 40),
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, usage_date)
);

alter table public.kyle_preferences enable row level security;
alter table public.kyle_conversations enable row level security;
alter table public.kyle_messages enable row level security;
alter table public.kyle_daily_usage enable row level security;

grant select, insert, update, delete on public.kyle_preferences to authenticated;
grant select, insert, update, delete on public.kyle_conversations to authenticated;
grant select, insert, update, delete on public.kyle_messages to authenticated;
revoke all on public.kyle_preferences, public.kyle_conversations, public.kyle_messages from anon, public;
revoke all on public.kyle_daily_usage from public, anon, authenticated;

create policy "Users manage their Kyle preferences"
  on public.kyle_preferences for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users manage their Kyle conversations"
  on public.kyle_conversations for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users manage their Kyle messages"
  on public.kyle_messages for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.consume_kyle_daily_request()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_usage_date date := (pg_catalog.now() at time zone 'UTC')::date;
  next_request_count integer;
begin
  if current_user_id is null then
    return false;
  end if;

  insert into public.kyle_daily_usage (user_id, usage_date, request_count)
  values (current_user_id, current_usage_date, 1)
  on conflict (user_id, usage_date) do update
    set request_count = public.kyle_daily_usage.request_count + 1,
        updated_at = pg_catalog.now()
    where public.kyle_daily_usage.request_count < 40
  returning request_count into next_request_count;

  return next_request_count is not null;
end;
$$;
revoke all on function public.consume_kyle_daily_request() from public, anon;
grant execute on function public.consume_kyle_daily_request() to authenticated;

commit;
