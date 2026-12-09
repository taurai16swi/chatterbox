import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const migrationUrl = new URL(
  "../../supabase/migrations/20261105083000_messaging_foundation.sql",
  import.meta.url,
);
const runtimeMigrationUrl = new URL(
  "../../supabase/migrations/20261105113000_messaging_runtime.sql",
  import.meta.url,
);
const groupMigrationUrl = new URL(
  "../../supabase/migrations/20261112100000_group_conversation_members.sql",
  import.meta.url,
);
const interactionMigrationUrl = new URL(
  "../../supabase/migrations/20261112143000_chat_interactions.sql",
  import.meta.url,
);
const deleteWindowMigrationUrl = new URL(
  "../../supabase/migrations/20261112150000_message_delete_window.sql",
  import.meta.url,
);
const repliesMigrationUrl = new URL(
  "../../supabase/migrations/20261112160000_message_replies.sql",
  import.meta.url,
);
const profileCustomizationMigrationUrl = new URL(
  "../../supabase/migrations/20261113100000_profile_customization.sql",
  import.meta.url,
);
const sharingMigrationUrl = new URL(
  "../../supabase/migrations/20261113120000_chat_sharing_events_emojis.sql",
  import.meta.url,
);
const sendGuardMigrationUrl = new URL(
  "../../supabase/migrations/20261113130000_conversation_send_guard.sql",
  import.meta.url,
);
const profilePhotoPrivacyMigrationUrl = new URL(
  "../../supabase/migrations/20261113140000_profile_photo_privacy.sql",
  import.meta.url,
);
const userStoriesMigrationUrl = new URL(
  "../../supabase/migrations/20261113160000_user_stories.sql",
  import.meta.url,
);
const storyUploadListingMigrationUrl = new URL(
  "../../supabase/migrations/20261113170000_story_upload_listing.sql",
  import.meta.url,
);
const storyInsertFixMigrationUrl = new URL(
  "../../supabase/migrations/20261113180000_fix_story_insert_trigger.sql",
  import.meta.url,
);
const storyEngagementMigrationUrl = new URL(
  "../../supabase/migrations/20261113200000_story_engagement.sql",
  import.meta.url,
);
const notificationsMigrationUrl = new URL(
  "../../supabase/migrations/20261113210000_in_app_notifications.sql",
  import.meta.url,
);
const storyReplyImmutabilityMigrationUrl = new URL(
  "../../supabase/migrations/20261113213000_message_story_reply_immutability.sql",
  import.meta.url,
);
const notificationsReadFixMigrationUrl = new URL(
  "../../supabase/migrations/20261113220000_notifications_read_function_fix.sql",
  import.meta.url,
);
const userFollowMigrationUrl = new URL(
  "../../supabase/migrations/20261113233000_user_follow_graph.sql",
  import.meta.url,
);
const followRequestsAndChatControlsMigrationUrl = new URL(
  "../../supabase/migrations/20261113233500_follow_requests_chat_controls.sql",
  import.meta.url,
);
const storyAudienceAndCallsMigrationUrl = new URL(
  "../../supabase/migrations/20261120100000_story_audiences_and_calls.sql",
  import.meta.url,
);
const callEndVisibilityMigrationUrl = new URL(
  "../../supabase/migrations/20261120110000_call_end_visibility_after_block.sql",
  import.meta.url,
);
const sql = await readFile(fileURLToPath(migrationUrl), "utf8");
const runtimeSql = await readFile(fileURLToPath(runtimeMigrationUrl), "utf8");
const groupSql = await readFile(fileURLToPath(groupMigrationUrl), "utf8");
const interactionSql = await readFile(fileURLToPath(interactionMigrationUrl), "utf8");
const deleteWindowSql = await readFile(fileURLToPath(deleteWindowMigrationUrl), "utf8");
const repliesSql = await readFile(fileURLToPath(repliesMigrationUrl), "utf8");
const profileCustomizationSql = await readFile(fileURLToPath(profileCustomizationMigrationUrl), "utf8");
const sharingSql = await readFile(fileURLToPath(sharingMigrationUrl), "utf8");
const sendGuardSql = await readFile(fileURLToPath(sendGuardMigrationUrl), "utf8");
const profilePhotoPrivacySql = await readFile(fileURLToPath(profilePhotoPrivacyMigrationUrl), "utf8");
const userStoriesSql = await readFile(fileURLToPath(userStoriesMigrationUrl), "utf8");
const storyUploadListingSql = await readFile(fileURLToPath(storyUploadListingMigrationUrl), "utf8");
const storyInsertFixSql = await readFile(fileURLToPath(storyInsertFixMigrationUrl), "utf8");
const storyEngagementSql = await readFile(fileURLToPath(storyEngagementMigrationUrl), "utf8");
const notificationsSql = await readFile(fileURLToPath(notificationsMigrationUrl), "utf8");
const storyReplyImmutabilitySql = await readFile(fileURLToPath(storyReplyImmutabilityMigrationUrl), "utf8");
const notificationsReadFixSql = await readFile(fileURLToPath(notificationsReadFixMigrationUrl), "utf8");
const userFollowSql = await readFile(fileURLToPath(userFollowMigrationUrl), "utf8");
const followRequestsAndChatControlsSql = await readFile(fileURLToPath(followRequestsAndChatControlsMigrationUrl), "utf8");
const storyAudienceAndCallsSql = await readFile(fileURLToPath(storyAudienceAndCallsMigrationUrl), "utf8");
const callEndVisibilitySql = await readFile(fileURLToPath(callEndVisibilityMigrationUrl), "utf8");

test("migration is transactional and does not perform destructive reset operations", () => {
  assert.match(sql, /^\s*begin;/i);
  assert.match(sql, /commit;\s*$/i);
  assert.doesNotMatch(sql, /\bdrop\s+(table|schema|policy)\b/i);
  assert.doesNotMatch(sql, /\btruncate\b/i);
  assert.doesNotMatch(sql, /\bdisable\s+row\s+level\s+security\b/i);
});

test("security-definer functions pin their search path", () => {
  const definerFunctions = sql.match(/\bsecurity\s+definer\b/gi) ?? [];
  const pinnedSearchPaths = sql.match(/\bsecurity\s+definer\s+set\s+search_path\s*=\s*''/gi) ?? [];

  assert.ok(definerFunctions.length > 0);
  assert.equal(pinnedSearchPaths.length, definerFunctions.length);
});

test("private foundation tables enable RLS", () => {
  const tables = [
    "profiles",
    "user_settings",
    "user_blocks",
    "contact_requests",
    "contacts",
    "conversations",
    "conversation_members",
    "messages",
    "message_receipts",
    "message_reactions",
  ];

  for (const table of tables) {
    assert.match(
      sql,
      new RegExp(`alter\\s+table\\s+public\\.${table}\\s+enable\\s+row\\s+level\\s+security`, "i"),
      `${table} must have RLS enabled`,
    );
  }
  assert.match(sql, /revoke all on table[\s\S]*?public\.message_reactions\s+from anon, authenticated/i);
});

test("conversation creation is authenticated, bounded, and validates blocks", () => {
  assert.match(sql, /create function public\.create_conversation\(/i);
  assert.match(sql, /security definer\s+set search_path = ''[\s\S]*?actor_id uuid := auth\.uid\(\)/i);
  assert.match(sql, /cardinality\(requested_member_ids\) > 49/i);
  assert.match(sql, /public\.user_blocks as block[\s\S]*?requested_member_ids/i);
  assert.match(sql, /public\.contacts as contact[\s\S]*?Conversation members must be contacts/i);
  assert.match(
    sql,
    /grant execute on function public\.create_conversation\(text, text, uuid\[\]\) to authenticated/i,
  );
  assert.match(
    sql,
    /revoke all on function public\.create_conversation\(text, text, uuid\[\]\) from public, anon/i,
  );
});

test("message policies bind sender identity and access to active membership", () => {
  assert.match(
    sql,
    /create policy "members read conversation messages"[\s\S]*?using \(public\.is_conversation_member\(conversation_id\)\)/i,
  );
  assert.match(
    sql,
    /create policy "members send messages as themselves"[\s\S]*?sender_id = \(select auth\.uid\(\)\)[\s\S]*?public\.is_conversation_member\(conversation_id\)/i,
  );
  assert.match(
    sql,
    /create function public\.is_conversation_member\(target_conversation_id uuid\)[\s\S]*?member\.user_id = \(select auth\.uid\(\)\)[\s\S]*?member\.left_at is null/i,
  );
});

test("conversation membership is created only by the restricted RPC", () => {
  assert.doesNotMatch(
    sql,
    /create policy[^;]*on public\.conversation_members for (insert|update|delete)/i,
  );
  assert.match(
    sql,
    /grant select on public\.conversations, public\.conversation_members to authenticated/i,
  );
});

test("group member names are available only to active conversation members", () => {
  assert.match(
    groupSql,
    /create function public\.list_conversation_members\(target_conversation_id uuid\)[\s\S]*?security definer\s+set search_path = ''/i,
  );
  assert.match(groupSql, /member\.left_at is null[\s\S]*?public\.is_conversation_member\(target_conversation_id\)/i);
  assert.match(
    groupSql,
    /revoke all on function public\.list_conversation_members\(uuid\) from public, anon[\s\S]*?grant execute on function public\.list_conversation_members\(uuid\) to authenticated/i,
  );
});

test("message changes obey the edit window and replace deleted text", () => {
  assert.match(
    deleteWindowSql,
    /create or replace function public\.guard_message_update\(\)[\s\S]*?new\.body is distinct from old\.body[\s\S]*?old\.created_at < pg_catalog\.now\(\) - interval '15 minutes'[\s\S]*?new\.deleted_at is distinct from old\.deleted_at[\s\S]*?old\.created_at < pg_catalog\.now\(\) - interval '15 minutes'[\s\S]*?new\.deleted_at := pg_catalog\.now\(\)[\s\S]*?new\.body := 'Message deleted'/i,
  );
});

test("reaction removals are soft, server-timed, and Realtime-safe", () => {
  assert.match(interactionSql, /alter table public\.message_reactions\s+add column removed_at timestamptz/i);
  assert.match(interactionSql, /new\.user_id is distinct from \(select auth\.uid\(\)\)/i);
  assert.match(interactionSql, /new\.removed_at := pg_catalog\.now\(\)/i);
  assert.match(interactionSql, /drop policy "users remove their own reactions"[\s\S]*?revoke delete on public\.message_reactions from authenticated/i);
  assert.match(interactionSql, /alter publication supabase_realtime add table public\.message_reactions/i);
});

test("message replies stay within the conversation and keep their target immutable", () => {
  assert.match(repliesSql, /^\s*begin;/i);
  assert.match(repliesSql, /commit;\s*$/i);
  assert.match(repliesSql, /add column reply_to_message_id uuid/i);
  assert.match(
    repliesSql,
    /foreign key \(conversation_id, reply_to_message_id\)[\s\S]*?references public\.messages \(conversation_id, id\)/i,
  );
  assert.match(
    repliesSql,
    /create or replace function public\.prepare_message_insert\(\)[\s\S]*?target\.conversation_id = new\.conversation_id[\s\S]*?target\.deleted_at is null/i,
  );
  assert.match(repliesSql, /new\.reply_to_message_id is distinct from old\.reply_to_message_id/i);
});

test("client timestamps and pre-approved contact requests are not trusted", () => {
  assert.match(
    sql,
    /create function public\.prepare_message_insert\(\)[\s\S]*?new\.created_at := pg_catalog\.now\(\)[\s\S]*?new\.edited_at := null[\s\S]*?new\.deleted_at := null/i,
  );
  assert.match(
    sql,
    /create function public\.prepare_contact_request_insert\(\)[\s\S]*?new\.status := 'pending'[\s\S]*?new\.created_at := pg_catalog\.now\(\)/i,
  );
  assert.match(
    sql,
    /create policy "users send unblocked contact requests"[\s\S]*?status = 'pending'/i,
  );
  assert.match(
    sql,
    /if old\.delivered_at is null and new\.delivered_at is not null then[\s\S]*?new\.delivered_at := pg_catalog\.now\(\)/i,
  );
});

test("profile search is bounded and enforces blocks and visibility preferences", () => {
  assert.match(
    sql,
    /create function public\.search_profiles\(search_prefix text, result_limit integer default 20\)[\s\S]*?security definer[\s\S]*?set search_path = ''/i,
  );
  assert.match(sql, /result_limit not between 1 and 50/i);
  assert.match(sql, /profile_photo_visibility = 'everyone'[\s\S]*?profile_photo_visibility = 'contacts'/i);
  assert.match(sql, /about_visibility = 'everyone'[\s\S]*?about_visibility = 'contacts'/i);
  assert.match(sql, /profile\.chatter_tag like[\s\S]*?escape '!'/i);
  assert.match(
    sql,
    /revoke all on function public\.search_profiles\(text, integer\) from public, anon[\s\S]*?grant execute on function public\.search_profiles\(text, integer\) to authenticated/i,
  );
  assert.match(sql, /using \(id = \(select auth\.uid\(\)\)\)/i);
});

test("read receipts honor the recipient setting and cannot be forged via timestamps", () => {
  assert.match(sql, /public\.user_allows_read_receipts\(uuid, uuid\)/i);
  assert.match(sql, /message\.sender_id = \(select auth\.uid\(\)\)/i);
  assert.match(sql, /settings\.read_receipts_enabled/i);
  assert.match(
    sql,
    /read_at is null[\s\S]*?settings\.user_id = \(select auth\.uid\(\)\)[\s\S]*?settings\.read_receipts_enabled/i,
  );
});

test("auth user trigger creates a profile and default settings without copying email", () => {
  assert.match(sql, /after insert on auth\.users[\s\S]*?execute function public\.create_profile_for_auth_user\(\)/i);
  assert.match(sql, /insert into public\.profiles \(id, display_name\)/i);
  assert.match(sql, /insert into public\.user_settings \(user_id\)/i);
  assert.match(sql, /from auth\.users as user_record\s+on conflict \(id\) do nothing/i);
  assert.match(sql, /from auth\.users as user_record\s+on conflict \(user_id\) do nothing/i);
  assert.doesNotMatch(sql, /new\.email/i);
});

test("runtime migration keeps waitlist writes server-only and enables Realtime", () => {
  assert.match(runtimeSql, /create table public\.waitlist_signups/i);
  assert.match(runtimeSql, /alter table public\.waitlist_signups enable row level security/i);
  assert.match(
    runtimeSql,
    /revoke all on table public\.waitlist_signups from public, anon, authenticated[\s\S]*?grant insert on table public\.waitlist_signups to service_role/i,
  );
  assert.match(runtimeSql, /alter publication supabase_realtime add table public\.messages/i);
  assert.match(runtimeSql, /alter publication supabase_realtime add table public\.message_receipts/i);
});

test("message receipt RPC derives recipient identity and limits receipt updates", () => {
  assert.match(
    runtimeSql,
    /create function public\.record_message_receipts\(\s*requested_message_ids uuid\[\],[\s\S]*?actor_id uuid := auth\.uid\(\)/i,
  );
  assert.match(runtimeSql, /cardinality\(requested_message_ids\) not between 1 and 100/i);
  assert.match(runtimeSql, /message\.sender_id = actor_id/i);
  assert.match(
    runtimeSql,
    /update public\.conversation_members as member[\s\S]*?set last_read_at = now\(\)[\s\S]*?where member\.user_id = actor_id/i,
  );
  assert.match(
    runtimeSql,
    /revoke all on function public\.record_message_receipts\(uuid\[\], boolean\) from public, anon[\s\S]*?grant execute on function public\.record_message_receipts\(uuid\[\], boolean\) to authenticated/i,
  );
});

test("profile customization enforces unique names and a database-side tag cooldown", () => {
  assert.match(profileCustomizationSql, /^\s*begin;/i);
  assert.match(profileCustomizationSql, /create unique index profiles_display_name_normalized_unique_idx\s+on public\.profiles \(lower\(btrim\(display_name\)\)\)/i);
  assert.match(profileCustomizationSql, /old\.chatter_tag_updated_at > pg_catalog\.now\(\) - interval '30 days'/i);
  assert.match(profileCustomizationSql, /new\.chatter_tag_updated_at := old\.chatter_tag_updated_at/i);
  assert.match(profileCustomizationSql, /profile-photos'[\s\S]*?10485760/i);
  assert.match(profileCustomizationSql, /users upload their own profile photos[\s\S]*?auth\.uid\(\)/i);
  assert.match(profileCustomizationSql, /commit;\s*$/i);
});

test("profile follows are private, authenticated, block-aware, and visibility-aware", () => {
  assert.match(userFollowSql, /^\s*begin;/i);
  assert.match(userFollowSql, /create table public\.user_follows[\s\S]*?primary key \(follower_id, followed_id\)[\s\S]*?follower_id <> followed_id/i);
  assert.match(userFollowSql, /alter table public\.user_follows enable row level security/i);
  assert.match(userFollowSql, /revoke all on public\.user_follows from public, anon, authenticated/i);
  assert.match(userFollowSql, /create function public\.get_profile_social\(target_user_id uuid\)[\s\S]*?security definer\s+set search_path = ''/i);
  assert.match(userFollowSql, /get_profile_social[\s\S]*?about_visibility[\s\S]*?profile_photo_visibility/i);
  assert.match(userFollowSql, /get_profile_social[\s\S]*?follower_count[\s\S]*?following_count[\s\S]*?is_following/i);
  assert.match(userFollowSql, /create function public\.set_profile_follow\([\s\S]*?security definer\s+set search_path = ''/i);
  assert.match(userFollowSql, /set_profile_follow[\s\S]*?target_user_id = actor_id[\s\S]*?public\.user_blocks/i);
  assert.match(userFollowSql, /on conflict \(follower_id, followed_id\) do nothing/i);
  assert.match(userFollowSql, /revoke all on function public\.get_profile_social\(uuid\) from public, anon[\s\S]*?grant execute on function public\.get_profile_social\(uuid\) to authenticated/i);
  assert.match(userFollowSql, /revoke all on function public\.set_profile_follow\(uuid, boolean\) from public, anon[\s\S]*?grant execute on function public\.set_profile_follow\(uuid, boolean\) to authenticated/i);
  assert.match(userFollowSql, /commit;\s*$/i);
});

test("follow requests require acceptance before counts change", () => {
  assert.match(followRequestsAndChatControlsSql, /^\s*begin;/i);
  assert.match(followRequestsAndChatControlsSql, /create table public\.user_follow_requests[\s\S]*?status in \('pending', 'accepted', 'declined'\)/i);
  assert.match(followRequestsAndChatControlsSql, /alter table public\.user_follow_requests enable row level security/i);
  assert.match(followRequestsAndChatControlsSql, /revoke all on public\.user_follow_requests from public, anon, authenticated/i);
  assert.match(followRequestsAndChatControlsSql, /create function public\.request_profile_follow[\s\S]*?insert into public\.user_follow_requests/i);
  assert.doesNotMatch(followRequestsAndChatControlsSql.match(/create function public\.request_profile_follow[\s\S]*?\$\$;/i)?.[0] ?? "", /insert into public\.user_follows/i);
  assert.match(followRequestsAndChatControlsSql, /create function public\.respond_profile_follow_request[\s\S]*?insert into public\.user_follows[\s\S]*?request_row\.from_user_id, actor_id/i);
  assert.match(followRequestsAndChatControlsSql, /revoke all on function public\.set_profile_follow\(uuid, boolean\) from public, anon, authenticated/i);
  assert.match(followRequestsAndChatControlsSql, /\s'%',\s*'!%'/i);
  assert.match(followRequestsAndChatControlsSql, /commit;\s*$/i);
});

test("chat controls enforce membership and message retention", () => {
  assert.match(followRequestsAndChatControlsSql, /^\s*begin;/i);
  assert.match(followRequestsAndChatControlsSql, /add column message_expiry_seconds integer/i);
  assert.match(followRequestsAndChatControlsSql, /add column incognito_mode boolean/i);
  assert.match(followRequestsAndChatControlsSql, /create function public\.set_conversation_muted[\s\S]*?where conversation_id = target_conversation_id and user_id = actor_id and left_at is null/i);
  assert.match(followRequestsAndChatControlsSql, /create function public\.clear_conversation_history[\s\S]*?where conversation_id = target_conversation_id and user_id = actor_id and left_at is null/i);
  assert.match(followRequestsAndChatControlsSql, /create function public\.set_conversation_message_behavior[\s\S]*?where m\.conversation_id = target_conversation_id and m\.user_id = actor_id and m\.left_at is null/i);
  assert.match(followRequestsAndChatControlsSql, /create function public\.exit_incognito_conversation[\s\S]*?and c\.incognito_mode[\s\S]*?delete from public\.messages where conversation_id = target_conversation_id/i);
  assert.match(followRequestsAndChatControlsSql, /create trigger messages_prepare_expiration before insert on public\.messages/i);
  assert.match(followRequestsAndChatControlsSql, /create function public\.purge_expired_chat_messages[\s\S]*?expires_at <= pg_catalog\.now\(\)/i);
  assert.match(followRequestsAndChatControlsSql, /create or replace function public\.list_my_conversations\([\s\S]*?own\.archived_at is null/i);
  assert.match(followRequestsAndChatControlsSql, /grant execute on function public\.exit_incognito_conversation\(uuid\) to authenticated/i);
  assert.match(followRequestsAndChatControlsSql, /commit;\s*$/i);
});

test("chat sharing, events and custom emojis stay bounded and conversation-scoped", () => {
  assert.match(sharingSql, /attachment_size between 1 and 10485760/i);
  assert.match(sharingSql, /chat-uploads'[\s\S]*?false, 10485760/i);
  assert.match(sharingSql, /conversation members read chat attachments[\s\S]*?is_conversation_member/i);
  assert.match(sharingSql, /create table public\.conversation_events[\s\S]*?conversation_events_message_fk/i);
  assert.match(sharingSql, /create function public\.create_conversation_event\([\s\S]*?security definer\s+set search_path = ''/i);
  assert.match(sharingSql, /create table public\.custom_emojis[\s\S]*?file_size between 1 and 524288/i);
  assert.match(sharingSql, /custom-emojis', true, 524288/i);
});

test("uploads and event creation preserve blocked-contact send rules", () => {
  assert.match(sendGuardSql, /create function public\.can_send_message_in_conversation\([\s\S]*?security definer\s+set search_path = ''/i);
  assert.match(sendGuardSql, /join public\.user_blocks as block/i);
  assert.match(sendGuardSql, /create trigger messages_guard_conversation_send[\s\S]*?before insert on public\.messages/i);
  assert.match(sendGuardSql, /conversation members upload chat attachments[\s\S]*?can_send_message_in_conversation/i);
});


test("profile photos use authenticated signed access and honor visibility settings", () => {
  assert.match(profileCustomizationSql, /'profile-photos',\s+'profile-photos',\s+false/i);
  assert.match(profilePhotoPrivacySql, /update storage\.buckets[\s\S]*?set public = false/i);
  assert.match(profilePhotoPrivacySql, /create function public\.can_view_profile_photo\([\s\S]*?security definer\s+set search_path = ''/i);
  assert.match(profilePhotoPrivacySql, /profile_photo_visibility in \('everyone', 'contacts'\)/i);
  assert.match(profilePhotoPrivacySql, /create policy "users see profile photos allowed by visibility settings"[\s\S]*?can_view_profile_photo/i);
});

test("stories expire after 24 hours and active media uses the visibility guard", () => {
  assert.match(userStoriesSql, /^\s*begin;/i);
  assert.match(userStoriesSql, /expires_at timestamptz not null default \(now\(\) \+ interval '24 hours'\)/i);
  assert.match(userStoriesSql, /new\.expires_at := new\.created_at \+ interval '24 hours'/i);
  assert.match(userStoriesSql, /char_length\(caption\) <= 280/i);
  assert.match(userStoriesSql, /media_size between 1 and 10485760/i);
  assert.match(userStoriesSql, /alter table public\.user_stories enable row level security/i);
  assert.match(userStoriesSql, /create policy "contacts read active stories"[\s\S]*?can_view_user_story\(user_id, expires_at\)/i);
  assert.match(userStoriesSql, /not exists \([\s\S]*?public\.user_blocks as block/i);
  assert.match(userStoriesSql, /user-stories', 'user-stories', false, 10485760/i);
  assert.match(userStoriesSql, /create policy "contacts read active story media"[\s\S]*?can_view_user_story_media/i);
  assert.match(userStoriesSql, /revoke all on public\.user_stories from public, anon, authenticated/i);
  assert.match(userStoriesSql, /commit;\s*$/i);
  assert.match(storyUploadListingSql, /create policy "users list their own story uploads"[\s\S]*?bucket_id = 'user-stories'[\s\S]*?auth\.uid\(\)/i);
  assert.match(storyUploadListingSql, /commit;\s*$/i);
});

test("story audiences use accepted follow edges and calls are private to direct chat participants", () => {
  assert.match(storyAudienceAndCallsSql, /^\s*begin;/i);
  assert.match(storyAudienceAndCallsSql, /story_visibility text not null default 'contacts'[\s\S]*?in \('everyone', 'contacts', 'followers', 'following', 'nobody'\)/i);
  assert.match(storyAudienceAndCallsSql, /create or replace function public\.can_view_user_story\([\s\S]*?not exists \([\s\S]*?public\.user_blocks as block[\s\S]*?when 'followers' then exists \([\s\S]*?follow_edge\.follower_id = \(select auth\.uid\(\)\)[\s\S]*?follow_edge\.followed_id = author_id[\s\S]*?when 'following' then exists/i);
  assert.match(storyAudienceAndCallsSql, /create or replace function public\.list_visible_story_authors\(requested_user_ids uuid\[\]\)[\s\S]*?security definer\s+set search_path = ''[\s\S]*?cardinality\(requested_user_ids\) > 200/i);
  assert.match(storyAudienceAndCallsSql, /revoke all on function public\.list_visible_story_authors\(uuid\[\]\) from public, anon[\s\S]*?grant execute on function public\.list_visible_story_authors\(uuid\[\]\) to authenticated/i);
  assert.match(storyAudienceAndCallsSql, /create table public\.call_sessions[\s\S]*?media_kind in \('audio', 'video'\)[\s\S]*?status in \('ringing', 'accepted', 'declined', 'ended'\)/i);
  assert.match(storyAudienceAndCallsSql, /create table public\.call_signals[\s\S]*?octet_length\(payload::text\) <= 100000/i);
  assert.match(storyAudienceAndCallsSql, /create function public\.start_direct_call\(target_conversation_id uuid, requested_media_kind text\)[\s\S]*?conversation\.type = 'direct'[\s\S]*?public\.contacts/i);
  assert.match(storyAudienceAndCallsSql, /create function public\.respond_to_call\(target_call_id uuid, requested_action text\)[\s\S]*?actor_id <> call_row\.callee_id[\s\S]*?call_row\.status <> 'ringing'/i);
  assert.match(storyAudienceAndCallsSql, /alter table public\.call_sessions enable row level security[\s\S]*?alter table public\.call_signals enable row level security[\s\S]*?revoke all on public\.call_sessions, public\.call_signals from public, anon, authenticated/i);
  assert.match(storyAudienceAndCallsSql, /alter publication supabase_realtime add table public\.call_sessions, public\.call_signals/i);
  assert.match(storyAudienceAndCallsSql, /commit;\s*$/i);
  assert.match(callEndVisibilitySql, /create or replace function public\.can_access_call\(target_call_id uuid\)[\s\S]*?call\.caller_id = \(select auth\.uid\(\)\) or call\.callee_id = \(select auth\.uid\(\)\)/i);
  assert.match(callEndVisibilitySql, /call\.status in \('ringing', 'accepted'\)[\s\S]*?public\.can_send_message_in_conversation/i);
  assert.match(callEndVisibilitySql, /call\.status in \('declined', 'ended'\)[\s\S]*?call\.expires_at > pg_catalog\.now\(\) - interval '2 minutes'/i);
  assert.match(callEndVisibilitySql, /revoke all on function public\.can_access_call\(uuid\) from public, anon[\s\S]*?grant execute on function public\.can_access_call\(uuid\) to authenticated/i);
  assert.match(callEndVisibilitySql, /commit;\s*$/i);
});

test("story insert trigger normalizes optional captions with PostgreSQL syntax", () => {
  assert.match(storyInsertFixSql, /^\s*begin;/i);
  assert.match(storyInsertFixSql, /create or replace function public\.prepare_user_story_insert\(\)[\s\S]*?set search_path = ''/i);
  assert.match(storyInsertFixSql, /new\.caption := pg_catalog\.btrim\(coalesce\(new\.caption, ''\)\)/i);
  assert.doesNotMatch(storyInsertFixSql, /pg_catalog\.coalesce/i);
  assert.match(storyInsertFixSql, /new\.expires_at := new\.created_at \+ interval '24 hours'/i);
  assert.match(storyInsertFixSql, /commit;\s*$/i);
});

test("story views are private to authors/viewers and reactions use the guarded toggle RPC", () => {
  assert.match(storyEngagementSql, /^\s*begin;/i);
  assert.match(storyEngagementSql, /create table public\.story_views[\s\S]*?primary key \(story_id, viewer_id\)/i);
  assert.match(storyEngagementSql, /new\.viewed_at := pg_catalog\.now\(\)/i);
  assert.match(storyEngagementSql, /story authors and viewers read active views[\s\S]*?story\.user_id = \(select auth\.uid\(\)\) or story_views\.viewer_id = \(select auth\.uid\(\)\)/i);
  assert.match(storyEngagementSql, /create table public\.story_reactions[\s\S]*?primary key \(story_id, reactor_id\)/i);
  assert.match(storyEngagementSql, /create function public\.toggle_story_reaction\(target_story_id uuid, requested_reaction text\)[\s\S]*?security definer\s+set search_path = ''/i);
  assert.match(storyEngagementSql, /author_id = actor_id[\s\S]*?not public\.can_view_user_story/i);
  assert.match(storyEngagementSql, /on conflict \(story_id, reactor_id\)[\s\S]*?do update set reaction = excluded\.reaction/i);
  assert.match(storyEngagementSql, /revoke all on function public\.toggle_story_reaction\(uuid, text\) from public, anon/i);
  assert.match(storyEngagementSql, /commit;\s*$/i);
});

test("notifications are private, server-generated, bounded, and support story replies", () => {
  assert.match(notificationsSql, /^\s*begin;/i);
  assert.match(notificationsSql, /create table public\.user_notifications[\s\S]*?recipient_id uuid not null[\s\S]*?notification_type in \('message', 'story_reply', 'contact_request', 'story_reaction'\)/i);
  assert.match(notificationsSql, /alter table public\.user_notifications enable row level security/i);
  assert.match(notificationsSql, /users read their own notifications[\s\S]*?recipient_id = \(select auth\.uid\(\)\)/i);
  assert.match(notificationsSql, /revoke all on public\.user_notifications from public, anon, authenticated/i);
  assert.match(notificationsSql, /create trigger messages_create_notifications[\s\S]*?after insert on public\.messages/i);
  assert.match(notificationsSql, /create trigger contact_requests_create_notification[\s\S]*?after insert on public\.contact_requests/i);
  assert.match(notificationsSql, /create trigger story_reactions_create_notification[\s\S]*?after insert or update on public\.story_reactions/i);
  assert.match(notificationsSql, /create function public\.guard_message_story_reply\(\)[\s\S]*?can_view_user_story[\s\S]*?conversation\.type = 'direct'/i);
  assert.match(notificationsSql, /create function public\.guard_message_story_reply\(\)[\s\S]*?security definer\s+set search_path = ''/i);
  assert.match(notificationsSql, /create function public\.list_my_notifications\(notification_limit integer default 50\)[\s\S]*?limit greatest\(1, least\(coalesce\(notification_limit, 50\), 100\)\)/i);
  assert.match(notificationsSql, /create function public\.mark_my_notifications_read\(notification_ids uuid\[\] default null\)[\s\S]*?cardinality\(notification_ids\) > 100[\s\S]*?recipient_id = actor_id/i);
  assert.match(notificationsSql, /revoke all on function public\.list_my_notifications\(integer\) from public, anon[\s\S]*?grant execute on function public\.list_my_notifications\(integer\) to authenticated/i);
  assert.match(notificationsSql, /alter publication supabase_realtime add table public\.user_notifications/i);
  assert.match(notificationsSql, /commit;\s*$/i);
  assert.match(storyReplyImmutabilitySql, /create function public\.guard_message_story_reply_update\(\)[\s\S]*?security definer\s+set search_path = ''/i);
  assert.match(storyReplyImmutabilitySql, /new\.story_reply_to_id is distinct from old\.story_reply_to_id[\s\S]*?raise exception/i);
  assert.match(storyReplyImmutabilitySql, /new\.story_reply_to_id is null[\s\S]*?not exists[\s\S]*?public\.user_stories/i);
  assert.match(storyReplyImmutabilitySql, /create trigger messages_guard_story_reply_update[\s\S]*?before update on public\.messages/i);
  assert.match(storyReplyImmutabilitySql, /commit;\s*$/i);
  assert.match(notificationsReadFixSql, /create or replace function public\.mark_my_notifications_read\(notification_ids uuid\[\] default null\)[\s\S]*?current_user_id uuid := auth\.uid\(\)/i);
  assert.match(notificationsReadFixSql, /update public\.user_notifications as notification[\s\S]*?notification\.recipient_id = current_user_id/i);
  assert.match(notificationsReadFixSql, /revoke all on function public\.mark_my_notifications_read\(uuid\[\]\) from public, anon[\s\S]*?grant execute on function public\.mark_my_notifications_read\(uuid\[\]\) to authenticated/i);
  assert.match(notificationsReadFixSql, /commit;\s*$/i);
});
