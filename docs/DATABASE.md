# Database

## Current state

The existing waitlist API writes to an externally provisioned
`waitlist_signups` table using the server-only service-role key. Its current
column expectations and data mapping are described in
[`frontend/docs/waitlist-backend.md`](../frontend/docs/waitlist-backend.md).
The remote table definition, triggers, and policies have not been inspected.

The repository contains 24 application migrations covering messaging, profiles,
media, stories, notifications, conversation controls, view-once and calls.
Check the applied migration state separately on each target environment. No
hosted database was contacted during this update.

## Migration policy

1. Inspect and record the target project's current schema and RLS state.
2. Confirm that the target is a non-production project before applying test
   migrations or test data.
3. Add forward-only, reviewed SQL migrations under `supabase/migrations/`.
4. Prefer additive changes, explicit constraints, indexes, and rollback
   guidance. Never disable RLS to make an application request succeed.
5. Test migrations and RLS with at least two distinct users, including
   unauthorized reads and writes, before production deployment.
6. Apply migrations through a controlled deployment process; do not run
   unreviewed schema changes from application startup.

## Local migration contents

The migration defines:

- `profiles` and `user_settings`, with a profile/default-settings auth-user
  trigger, safe backfill for existing auth users, and normalized, unique
  ChatterTags. Deleting an auth user nulls retained message/conversation
  creator references rather than deleting the conversation history.
- A bounded `search_profiles` RPC that returns only public profile fields,
  honors the profile photo/about visibility settings, and excludes blocked
  users. Direct profile-table reads are limited to the caller's own profile.
- `contacts`, `contact_requests`, and `user_blocks`, with participant checks,
  request status constraints, and contact creation on acceptance.
- `conversations` and `conversation_members`, with direct/group constraints,
  bounded member creation, and membership read policies.
- `messages`, `message_receipts`, and `message_reactions`, with idempotency
  keys, server-assigned message/receipt timestamps, history indexes,
  edit-window enforcement, and membership-scoped RLS.
- Profile customization adds case-insensitive unique display names, a
  database-enforced 30-day ChatterTag cooldown, and private profile-photo
  storage governed by visibility settings.
- Chat sharing adds 10 MiB private attachments, conversation events, and
  owner-created custom emoji with a 512 KiB image limit. Attachment and event
  writes remain scoped to active conversation members.
- Status stories use a private storage bucket, 280-character captions, and
  optional image/video uploads up to 10 MiB. Server-side triggers set the
  creation and 24-hour expiration times. RLS permits reads only to the author
  and accepted contacts, excluding either-direction blocks; signed media URLs
  are limited to the story's remaining lifetime. Authors can delete stories
  early.
- A follow-up storage policy lets an authenticated user check their own upload
  before posting, while story viewers still require an active story and contact
  authorization.
- Story views are recorded once per viewer/story, with server timestamps and
  row access limited to the active story's author or the viewer themselves.
  Reactions are changed or removed through an authenticated RPC; authors can
  read active-story reactions and each reacting contact can read their own.
- In-app notifications are written by database triggers for new messages,
  contact requests, story replies, and story reactions. Recipient-scoped RLS
  permits reads only by the recipient; clients mark items read through a
  bounded RPC. A second RPC returns at most 100 recent items. Story-reply
  message references are constrained to an active, visible story author's
  direct conversation and cannot be changed after insertion.

The `create_conversation` security-definer RPC derives the creator from
`auth.uid()`, validates the member list and blocks, deduplicates direct
conversations, requires all participants to be accepted contacts, and inserts
membership atomically. Clients cannot insert or edit membership rows directly.
Function privileges are restricted to authenticated users. Group invitations
and subsequent membership administration still need separate APIs/RPCs.

The migrations do not define devices, presence, typing, calls,
or group-management RPCs. Profile visibility preferences are
enforced by the search RPC used by the profile-search endpoint. Read-receipt
preferences constrain receipt access. The MVP includes profile, contact,
conversation, message, and receipt routes with matching UI. Profile results
are conservatively omitted unless both profile-photo and about settings
permit access.

Every private table in the foundation migration enables RLS. The integration
fixtures assert RLS policies, foreign keys, triggers/functions, grants, and
three-user isolation across profile visibility, contacts, blocks, group/direct
membership, messages, receipts, and reactions. See [`TESTING.md`](./TESTING.md)
for the current verification status. The runtime migration adds messages and
receipts to the local Realtime publication; hosted configuration remains
unverified.

The server must not treat a client-supplied user ID as identity. Service-role
access bypasses RLS and must remain limited to trusted server operations.

## Verification status

All current migrations through `20261113200000_story_engagement.sql` were applied
to the local Supabase stack. Hosted schema
compatibility and deployment privileges remain unverified; no hosted database
was contacted.
