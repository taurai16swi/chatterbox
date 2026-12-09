begin;
\set ON_ERROR_STOP on
\echo 'Preparing isolated users and transaction'

create function public.test_assert(condition boolean, description text)
returns void
language plpgsql
as $$
begin
  if condition is distinct from true then
    raise exception 'Assertion failed: %', description;
  end if;
end;
$$;

create function public.test_expect_error(statement text, expected_state text, description text)
returns void
language plpgsql
as $$
declare
  actual_state text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual_state = returned_sqlstate;
    if actual_state = expected_state then
      return;
    end if;
    raise exception 'Expected SQLSTATE %, got % for %', expected_state, actual_state, description;
  end;
  raise exception 'Expected SQLSTATE % for %, but statement succeeded', expected_state, description;
end;
$$;

grant execute on function public.test_assert(boolean, text) to authenticated;
grant execute on function public.test_expect_error(text, text, text) to authenticated;

insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', '{"display_name":"Alice"}'),
  ('00000000-0000-0000-0000-000000000002', '{"display_name":"Bob"}'),
  ('00000000-0000-0000-0000-000000000003', '{"display_name":"Charlie"}');

update public.profiles
set chatter_tag = case id
  when '00000000-0000-0000-0000-000000000001' then 'alice_123'
  when '00000000-0000-0000-0000-000000000002' then 'bob_123'
  else 'charlie_123'
end
where id in (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000003'
);

\echo 'Checking table grants and relational constraints'
select public.test_assert(
  (select count(*) = 3 from public.user_settings),
  'auth-user trigger creates settings for new users'
);
select public.test_expect_error(
  $$insert into public.contacts (user_a_id, user_b_id)
    values ('00000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000099')$$,
  '23503',
  'contact foreign keys reject unknown users'
);

\echo 'Checking installed schema, trigger, function, policy, and grant catalog'
select public.test_assert(
  not has_table_privilege('anon', 'public.messages', 'select')
  and not has_table_privilege('anon', 'public.conversation_members', 'insert')
  and has_table_privilege('authenticated', 'public.messages', 'insert')
  and not has_table_privilege('authenticated', 'public.conversation_members', 'insert'),
  'table grants separate anonymous, member, and privileged operations'
);
select public.test_expect_error(
  $$insert into public.user_blocks (blocker_id, blocked_id)
    values ('00000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000001')$$,
  '23514',
  'self-block constraint'
);

select public.test_assert(
  (select count(*) = 10
   from pg_catalog.pg_class as relation
   join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
   where namespace.nspname = 'public'
     and relation.relkind = 'r'
     and relation.relname in (
       'profiles', 'user_settings', 'user_blocks', 'contact_requests', 'contacts',
       'conversations', 'conversation_members', 'messages', 'message_receipts',
       'message_reactions'
     )),
  'all ten foundation tables were created'
);
select public.test_assert(
  (select count(*) >= 18
   from pg_catalog.pg_constraint as constraint_record
   join pg_catalog.pg_class as relation on relation.oid = constraint_record.conrelid
   join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
   where namespace.nspname = 'public'
     and constraint_record.contype = 'f'
     and constraint_record.convalidated),
  'at least the original eighteen foreign keys are validated'
);
select public.test_assert(
  (select count(*) >= 14
   from pg_catalog.pg_trigger as trigger_record
   join pg_catalog.pg_class as relation on relation.oid = trigger_record.tgrelid
   join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
   where not trigger_record.tgisinternal
     and (
       namespace.nspname = 'auth' and relation.relname = 'users'
       or namespace.nspname = 'public' and relation.relname in (
         'profiles', 'user_settings', 'contact_requests', 'conversations',
         'messages', 'message_receipts', 'message_reactions'
       )
     )),
  'all fourteen application and auth triggers are installed'
);
select public.test_assert(
  (select count(*) = 20
   from pg_catalog.pg_proc as procedure
   join pg_catalog.pg_namespace as namespace on namespace.oid = procedure.pronamespace
   where namespace.nspname = 'public'
     and procedure.proname in (
       'set_updated_at', 'create_profile_for_auth_user', 'is_conversation_member',
       'search_profiles', 'user_allows_read_receipts', 'create_conversation',
       'guard_contact_request_update', 'add_contacts_for_accepted_request',
       'guard_message_update', 'prepare_message_insert',
       'guard_message_receipt_update', 'prepare_contact_request_insert',
       'prepare_message_receipt_insert', 'record_message_receipts',
       'list_my_conversations', 'list_my_contacts', 'list_my_contact_requests',
       'list_conversation_members', 'guard_message_reaction_update',
       'update_conversation_after_message'
     )),
  'all twenty foundation, runtime, group, and chat interaction functions are installed'
);
select public.test_assert(
  (select count(*) >= 12
   from pg_catalog.pg_proc as procedure
   join pg_catalog.pg_namespace as namespace on namespace.oid = procedure.pronamespace
   where namespace.nspname = 'public'
     and procedure.prosecdef
     and 'search_path=""' = any(procedure.proconfig)),
  'all twelve security-definer functions pin an empty search path'
);
select public.test_assert(
  (select count(*) = 10
   from pg_catalog.pg_class as relation
   join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
   where namespace.nspname = 'public'
     and relation.relname in (
       'profiles', 'user_settings', 'user_blocks', 'contact_requests', 'contacts',
       'conversations', 'conversation_members', 'messages', 'message_receipts',
       'message_reactions'
     )
     and relation.relrowsecurity),
  'RLS is enabled on all foundation tables'
);
select public.test_assert(
  (select count(distinct policy.tablename) >= 10
   from pg_catalog.pg_policies as policy
   where policy.schemaname = 'public'
     and 'authenticated' = any(policy.roles)),
  'every foundation table has authenticated RLS policies'
);
select public.test_assert(
  not has_function_privilege('anon', 'public.create_conversation(text,text,uuid[])', 'execute')
  and has_function_privilege('authenticated', 'public.create_conversation(text,text,uuid[])', 'execute')
  and has_function_privilege('authenticated', 'public.search_profiles(text,integer)', 'execute')
  and not has_table_privilege('authenticated', 'public.messages', 'delete')
  and not has_table_privilege('authenticated', 'public.contacts', 'insert')
  and has_table_privilege('authenticated', 'public.message_reactions', 'update')
  and not has_table_privilege('authenticated', 'public.message_reactions', 'delete')
  and has_function_privilege(
    'authenticated',
    'public.record_message_receipts(uuid[],boolean)',
    'execute'
  )
  and has_function_privilege(
    'authenticated',
    'public.list_conversation_members(uuid)',
    'execute'
  )
  and not has_function_privilege(
    'anon',
    'public.list_conversation_members(uuid)',
    'execute'
  )
  and not has_function_privilege(
    'anon',
    'public.record_message_receipts(uuid[],boolean)',
    'execute'
  ),
  'function and table grants match the intended least-privilege surface'
);
select public.test_assert(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'public.waitlist_signups'::regclass)
  and has_table_privilege('service_role', 'public.waitlist_signups', 'insert')
  and not has_table_privilege('anon', 'public.waitlist_signups', 'insert')
  and exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  )
  and exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_reactions'
  ),
  'waitlist persistence is private and messages and reactions are published for Realtime'
);

\echo 'Testing Alice profile privacy and contact request'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.test_assert(
  (select count(*) = 1 from public.search_profiles('bob', 20)),
  'Alice can discover Bob while his profile is visible'
);
select public.test_assert(
  (select count(*) = 0 from public.profiles where id = '00000000-0000-0000-0000-000000000002'),
  'Alice cannot directly read Bob profile row'
);
select public.test_assert(
  (select count(*) = 0 from public.user_settings where user_id = '00000000-0000-0000-0000-000000000002'),
  'Alice cannot read Bob private settings'
);
select public.test_assert(
  (select count(*) = 0 from public.search_profiles('bo%', 20)),
  'profile search escapes wildcard characters'
);
insert into public.contact_requests (from_user_id, to_user_id, status, created_at)
values (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  'accepted',
  '2000-01-01'
);
select public.test_assert(
  (select status = 'pending' and created_at > now() - interval '1 minute'
   from public.contact_requests
   where from_user_id = '00000000-0000-0000-0000-000000000001'
     and to_user_id = '00000000-0000-0000-0000-000000000002'),
  'client cannot forge contact request status or timestamp'
);
select public.test_expect_error(
  $$select public.create_conversation('direct', null, array['00000000-0000-0000-0000-000000000002']::uuid[])$$,
  '42501',
  'conversation creation requires accepted contact'
);
reset role;

\echo 'Testing Bob privacy controls and accepting Alice request'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
update public.user_settings
set profile_photo_visibility = 'contacts',
    about_visibility = 'contacts'
where user_id = '00000000-0000-0000-0000-000000000002';
select public.test_assert(
  (select count(*) = 0 from public.search_profiles('bob', 20)),
  'Bob can hide his profile from search'
);
update public.contact_requests
set status = 'accepted'
where from_user_id = '00000000-0000-0000-0000-000000000001'
  and to_user_id = '00000000-0000-0000-0000-000000000002'
  and status = 'pending';
select public.test_assert(
  (select count(*) = 1 from public.contacts
   where user_a_id = '00000000-0000-0000-0000-000000000001'
     and user_b_id = '00000000-0000-0000-0000-000000000002'),
  'accepting a request creates a canonical contact'
);
reset role;

\echo 'Testing profile visibility for contacts and direct conversation creation'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.test_assert(
  (select count(*) = 1 from public.search_profiles('bob', 20)),
  'accepted contacts can see a contact-only profile'
);
select set_config(
  'test.direct_conversation_id',
  public.create_conversation('direct', null, array['00000000-0000-0000-0000-000000000002']::uuid[])::text,
  true
);
select set_config(
  'test.group_conversation_id',
  public.create_conversation('group', 'Foundation test group', array['00000000-0000-0000-0000-000000000002']::uuid[])::text,
  true
);
select public.test_assert(
  (select count(*) = 2 from public.conversation_members
   where conversation_id = current_setting('test.direct_conversation_id')::uuid
     and left_at is null),
  'direct conversation creation enrolls exactly its participants'
);
select public.test_assert(
  (select role = 'owner' from public.conversation_members
   where conversation_id = current_setting('test.group_conversation_id')::uuid
     and user_id = '00000000-0000-0000-0000-000000000001'),
  'group creator is assigned owner role'
);
select public.test_assert(
  (select count(*) = 2
   from public.list_conversation_members(current_setting('test.group_conversation_id')::uuid)),
  'group members can load the names of active participants'
);
select public.test_expect_error(
  $$select public.create_conversation('direct', null, array['00000000-0000-0000-0000-000000000001']::uuid[])$$,
  '22023',
  'self-membership is rejected'
);
select public.test_expect_error(
  $$select public.create_conversation('invalid', null, array['00000000-0000-0000-0000-000000000002']::uuid[])$$,
  '22023',
  'unsupported conversation type is rejected'
);
reset role;

\echo 'Testing Bob membership, message insertion, receipts, and reactions'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select public.test_assert(
  (select count(*) = 1 from public.conversations
   where id = current_setting('test.direct_conversation_id')::uuid),
  'conversation member can read the conversation'
);
select public.test_assert(
  public.create_conversation('direct', null, array['00000000-0000-0000-0000-000000000001']::uuid[])
    = current_setting('test.direct_conversation_id')::uuid,
  'direct conversation creation is idempotent for a participant pair'
);
select public.test_expect_error(
  $$insert into public.messages (conversation_id, sender_id, client_message_id, body)
    values (current_setting('test.direct_conversation_id')::uuid,
            '00000000-0000-0000-0000-000000000001',
            '10000000-0000-0000-0000-000000000001',
            'Spoofed sender')$$,
  '42501',
  'member cannot impersonate another sender'
);
select public.test_expect_error(
  $$insert into public.messages (conversation_id, sender_id, client_message_id, body)
    values (current_setting('test.direct_conversation_id')::uuid,
            '00000000-0000-0000-0000-000000000002',
            '10000000-0000-0000-0000-000000000002',
            '   ')$$,
  '23514',
  'blank messages are rejected'
);
select public.test_expect_error(
  $$insert into public.message_receipts (conversation_id, message_id, user_id)
    values (current_setting('test.direct_conversation_id')::uuid,
            '20000000-0000-0000-0000-000000000001',
            '00000000-0000-0000-0000-000000000002')$$,
  '42501',
  'recipient cannot forge a receipt for an unavailable message'
);
reset role;

\echo 'Testing Alice message persistence and receipt visibility'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
insert into public.messages (conversation_id, sender_id, client_message_id, body, created_at)
values (
  current_setting('test.direct_conversation_id')::uuid,
  '00000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  'Persisted message',
  '2000-01-01'
);
select set_config(
  'test.message_id',
  (select id::text from public.messages
   where sender_id = '00000000-0000-0000-0000-000000000001'
     and client_message_id = '10000000-0000-0000-0000-000000000001'),
  true
);
select public.test_assert(
  (select created_at > now() - interval '1 minute'
   from public.messages where id = current_setting('test.message_id')::uuid),
  'message timestamp is assigned by the database'
);
update public.messages
set body = 'Edited persisted message'
where id = current_setting('test.message_id')::uuid;
select public.test_assert(
  (select body = 'Edited persisted message'
      and edited_at > now() - interval '1 minute'
   from public.messages where id = current_setting('test.message_id')::uuid),
  'sender can edit a recent message and edit time is assigned by the database'
);
select public.test_expect_error(
  $$insert into public.messages (conversation_id, sender_id, client_message_id, body)
    values (current_setting('test.direct_conversation_id')::uuid,
            '00000000-0000-0000-0000-000000000001',
            '10000000-0000-0000-0000-000000000001',
            'Duplicate')$$,
  '23505',
  'message idempotency key prevents duplicates'
);
select public.test_expect_error(
  $$insert into public.message_receipts (conversation_id, message_id, user_id)
    values (current_setting('test.direct_conversation_id')::uuid,
            current_setting('test.message_id')::uuid,
            '00000000-0000-0000-0000-000000000001')$$,
  '42501',
  'sender cannot create a recipient receipt'
);
select public.test_assert(
  (select count(*) = 0 from public.message_receipts
   where message_id = current_setting('test.message_id')::uuid),
  'receipt is hidden until created by the recipient'
);
reset role;

\echo 'Testing Bob delivery/read receipts and reactions'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
insert into public.message_receipts (conversation_id, message_id, user_id, delivered_at, read_at)
values (
  current_setting('test.direct_conversation_id')::uuid,
  current_setting('test.message_id')::uuid,
  '00000000-0000-0000-0000-000000000002',
  '2000-01-01',
  '2000-01-01'
);
update public.message_receipts
set read_at = '2000-01-01'
where message_id = current_setting('test.message_id')::uuid
  and user_id = '00000000-0000-0000-0000-000000000002';
select public.test_assert(
  (select delivered_at > now() - interval '1 minute'
       and read_at > now() - interval '1 minute'
   from public.message_receipts
   where message_id = current_setting('test.message_id')::uuid
     and user_id = '00000000-0000-0000-0000-000000000002'),
  'receipt timestamps are server assigned and monotonic'
);
select public.test_assert(
  (select count(*) = 1 from public.message_receipts
   where message_id = current_setting('test.message_id')::uuid
     and user_id = '00000000-0000-0000-0000-000000000002'),
  'recipient can read their own receipt'
);
insert into public.messages (
  conversation_id, sender_id, client_message_id, body, reply_to_message_id
)
values (
  current_setting('test.direct_conversation_id')::uuid,
  '00000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000102',
  'A reply to Alice',
  current_setting('test.message_id')::uuid
);
select set_config(
  'test.reply_message_id',
  (select id::text from public.messages
   where sender_id = '00000000-0000-0000-0000-000000000002'
     and client_message_id = '10000000-0000-0000-0000-000000000102'),
  true
);
select public.test_assert(
  (select reply_to_message_id = current_setting('test.message_id')::uuid
   from public.messages where id = current_setting('test.reply_message_id')::uuid),
  'conversation member can reply to an available message'
);
select public.test_expect_error(
  $$insert into public.messages (
      conversation_id, sender_id, client_message_id, body, reply_to_message_id
    ) values (
      current_setting('test.group_conversation_id')::uuid,
      '00000000-0000-0000-0000-000000000002',
      '10000000-0000-0000-0000-000000000103',
      'Cross-conversation reply',
      current_setting('test.message_id')::uuid
    )$$,
  '22023',
  'reply targets cannot cross conversations'
);
insert into public.message_reactions (conversation_id, message_id, user_id, reaction)
values (
  current_setting('test.direct_conversation_id')::uuid,
  current_setting('test.message_id')::uuid,
  '00000000-0000-0000-0000-000000000002',
  'heart'
);
select public.test_assert(
  (select count(*) = 1 from public.message_reactions
   where message_id = current_setting('test.message_id')::uuid
     and user_id = '00000000-0000-0000-0000-000000000002'
     and removed_at is null),
  'member can create and read a reaction'
);
select public.test_expect_error(
  $$delete from public.message_reactions
    where message_id = current_setting('test.message_id')::uuid
      and user_id = '00000000-0000-0000-0000-000000000002'$$,
  '42501',
  'reaction removals must use the realtime-safe update'
);
update public.message_reactions
set removed_at = '2000-01-01'
where message_id = current_setting('test.message_id')::uuid
  and user_id = '00000000-0000-0000-0000-000000000002';
select public.test_assert(
  (select removed_at > now() - interval '1 minute'
   from public.message_reactions
   where message_id = current_setting('test.message_id')::uuid
     and user_id = '00000000-0000-0000-0000-000000000002'),
  'reaction removal timestamp is server assigned'
);
update public.message_reactions
set removed_at = null
where message_id = current_setting('test.message_id')::uuid
  and user_id = '00000000-0000-0000-0000-000000000002';
select public.test_assert(
  (select removed_at is null
   from public.message_reactions
   where message_id = current_setting('test.message_id')::uuid
     and user_id = '00000000-0000-0000-0000-000000000002'),
  'member can restore their reaction on an active message'
);
update public.user_settings
set read_receipts_enabled = false
where user_id = '00000000-0000-0000-0000-000000000002';
select public.record_message_receipts(
  array[current_setting('test.message_id')::uuid],
  true
);
select public.test_assert(
  (select last_read_at is not null
   from public.conversation_members
   where conversation_id = current_setting('test.direct_conversation_id')::uuid
     and user_id = '00000000-0000-0000-0000-000000000002'),
  'recipient can update their private unread position through the receipt RPC'
);
reset role;

\echo 'Testing sender receipt visibility preference and outsider denial'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.test_assert(
  (select count(*) = 0 from public.message_receipts
   where message_id = current_setting('test.message_id')::uuid
     and user_id = '00000000-0000-0000-0000-000000000002'),
  'sender cannot view read receipt when recipient disabled read receipts'
);
update public.messages
set deleted_at = '2000-01-01'
where id = current_setting('test.message_id')::uuid;
select public.test_assert(
  (select body = 'Message deleted'
      and deleted_at > now() - interval '1 minute'
   from public.messages where id = current_setting('test.message_id')::uuid),
  'sender soft deletion replaces message text and uses database time'
);
select public.test_expect_error(
  $$insert into public.messages (
      conversation_id, sender_id, client_message_id, body, reply_to_message_id
    ) values (
      current_setting('test.direct_conversation_id')::uuid,
      '00000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000105',
      'Reply to deleted text',
      current_setting('test.message_id')::uuid
    )$$,
  '22023',
  'deleted messages cannot be reply targets'
);
with attempted as (
  update public.messages set body = 'Restored text'
  where id = current_setting('test.message_id')::uuid returning id
)
select public.test_assert((select count(*) = 0 from attempted),
  'RLS prevents deleted messages being edited again');
select public.test_assert(
  (select body = 'Message deleted' from public.messages where id = current_setting('test.message_id')::uuid),
  'deleted message remains unchanged'
);
select public.test_expect_error(
  $$insert into public.conversation_members (conversation_id, user_id)
    values (current_setting('test.direct_conversation_id')::uuid,
            '00000000-0000-0000-0000-000000000003')$$,
  '42501',
  'participant cannot add members directly'
);
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true); 
select public.test_assert(
  (select count(*) = 0 from public.conversations
   where id = current_setting('test.direct_conversation_id')::uuid),
  'outsider cannot read direct conversation'
);
select public.test_assert(
  (select count(*) = 0 from public.conversation_members
   where conversation_id = current_setting('test.group_conversation_id')::uuid),
  'outsider cannot read group membership'
);
select public.test_assert(
  (select count(*) = 0 from public.messages
   where id = current_setting('test.message_id')::uuid),
  'outsider cannot read messages'
);
select public.test_assert(
  (select count(*) = 0 from public.message_reactions
   where message_id = current_setting('test.message_id')::uuid),
  'outsider cannot read reactions'
);
select public.test_assert(
  (select count(*) = 0
   from public.list_my_conversations()
   where conversation_id = current_setting('test.direct_conversation_id')::uuid),
  'conversation summaries are scoped to the authenticated user'
);
select public.test_expect_error(
  $$insert into public.messages (conversation_id, sender_id, client_message_id, body)
    values (current_setting('test.direct_conversation_id')::uuid,
            '00000000-0000-0000-0000-000000000003',
            '10000000-0000-0000-0000-000000000003',
            'Unauthorized')$$,
  '42501',
  'outsider cannot insert messages'
);
select public.test_expect_error(
  $$insert into public.message_reactions (conversation_id, message_id, user_id, reaction)
    values (current_setting('test.direct_conversation_id')::uuid,
            current_setting('test.message_id')::uuid,
            '00000000-0000-0000-0000-000000000003',
            'heart')$$,
  '42501',
  'outsider cannot insert reactions'
);
select public.test_assert(
  (select count(*) = 0
   from public.list_conversation_members(current_setting('test.group_conversation_id')::uuid)),
  'non-members cannot inspect group participants'
);
select public.test_expect_error(
  $$select public.create_conversation('group', 'Invalid member', array['00000000-0000-0000-0000-000000000099']::uuid[])$$,
  '22023',
  'unknown users cannot be added to conversations'
);
reset role;

\echo 'Testing authenticated call signaling and outsider isolation'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select set_config('test.call_id', (public.start_direct_call(current_setting('test.direct_conversation_id')::uuid, 'audio')).id::text, true);
insert into public.call_signals (call_id, sender_id, signal_type, payload)
values (current_setting('test.call_id')::uuid, '00000000-0000-0000-0000-000000000001', 'offer', '{"type":"offer","sdp":"test-offer"}');
select public.test_expect_error(
  $$insert into public.call_signals (call_id, sender_id, signal_type, payload)
    values (current_setting('test.call_id')::uuid, '00000000-0000-0000-0000-000000000002', 'candidate', '{"candidate":"forged"}')$$,
  '42501', 'sender identity cannot be forged');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
select public.test_assert((select count(*) = 0 from public.call_sessions where id = current_setting('test.call_id')::uuid), 'outsider cannot read call');
select public.test_assert((select count(*) = 0 from public.call_signals where call_id = current_setting('test.call_id')::uuid), 'outsider cannot read signals');
select public.test_expect_error(
  $$insert into public.call_signals (call_id, sender_id, signal_type, payload)
    values (current_setting('test.call_id')::uuid, '00000000-0000-0000-0000-000000000003', 'candidate', '{"candidate":"outsider"}')$$,
  '42501', 'outsider cannot send signals');
select public.test_expect_error(
  $$select public.respond_to_call(current_setting('test.call_id')::uuid, 'accept')$$,
  '42501', 'outsider cannot accept call');
select public.test_assert(not has_table_privilege('authenticated', 'public.view_once_message_payloads', 'select'), 'view-once payload is not directly readable by authenticated users');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select public.test_assert((select count(*) = 1 from public.call_signals where call_id = current_setting('test.call_id')::uuid), 'callee can read offer');
select public.respond_to_call(current_setting('test.call_id')::uuid, 'accept');
insert into public.call_signals (call_id, sender_id, signal_type, payload)
values (current_setting('test.call_id')::uuid, '00000000-0000-0000-0000-000000000002', 'answer', '{"type":"answer","sdp":"test-answer"}');
select public.respond_to_call(current_setting('test.call_id')::uuid, 'end');
reset role;

\echo 'Testing block enforcement and profile search exclusion'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
insert into public.user_blocks (blocker_id, blocked_id)
values (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002'
);
select public.test_assert(
  (select count(*) = 0 from public.search_profiles('bob', 20)),
  'blocked users are excluded from profile search'
);
select public.test_expect_error(
  $$select public.create_conversation('direct', null, array['00000000-0000-0000-0000-000000000002']::uuid[])$$,
  '42501',
  'blocked users cannot create conversations'
);
select public.test_expect_error(
  $$insert into public.messages (conversation_id, sender_id, client_message_id, body)
    values (current_setting('test.direct_conversation_id')::uuid,
            '00000000-0000-0000-0000-000000000001',
            '10000000-0000-0000-0000-000000000004',
            'Message to blocked contact')$$,
  '42501',
  'blocked direct conversation cannot receive new messages'
);
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select public.test_expect_error(
  $$insert into public.contact_requests (from_user_id, to_user_id)
    values ('00000000-0000-0000-0000-000000000002',
            '00000000-0000-0000-0000-000000000001')$$,
  '42501',
  'blocked users cannot create contact requests'
);
reset role;

rollback;
\echo 'PostgreSQL messaging foundation integration checks passed'
