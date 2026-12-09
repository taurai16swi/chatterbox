# Architecture

## Current repository

The application is a Next.js App Router project in `frontend/` (Next.js 16,
React 19, TypeScript, Tailwind CSS). It provides the branded landing and
waitlist pages, email/password sign-in, profile setup, contact requests, and a
direct and group-message inbox. Authenticated API routes use request-scoped Supabase
clients; the waitlist and specific message-media and view-once routes use a
separate server-only service-role client after their own authorization checks.
The `backend/` directory contains disposable PostgreSQL integration fixtures,
not a separate runtime service.

## Foundation decisions

- Extend the existing Next.js application; do not introduce a competing app
  or a separate backend until a concrete requirement needs one.
- Keep privileged Supabase operations server-side. Never import the
  service-role client into browser code.
- Keep user-scoped operations under the authenticated user's Supabase session
  so PostgreSQL RLS can authorize them. The existing service-role paths are
  narrowly scoped trusted server work and must be reviewed separately.
- Use versioned, additive SQL migrations for application schema changes.
  Review the live schema before authoring migrations and apply them to a
  confirmed non-production project before production.
- Use Supabase Auth for identity, PostgreSQL with RLS for durable private
  data, Realtime for notifications of persisted changes, and private Storage
  buckets for media where the project configuration supports them.
- Treat the database as the source of truth. Realtime events and optimistic
  UI updates must not replace persistence or authorization checks.
- Add features in the phases in `IMPLEMENTATION_PROGRESS.md`; do not present
  unconfigured integrations as working features.

## Implemented boundaries

- `frontend/app/`: routes and route handlers.
- `frontend/lib/supabase/`: server and (if needed) public-key browser clients,
  kept separate by privilege.
- `frontend/lib/<domain>/`: typed validation and domain-specific data access.
- `supabase/migrations/`: reviewed, versioned schema and policy changes.
- `docs/`: setup, architecture, data, API, security, deployment, and testing
  guidance.

The original foundation spanned seventeen migrations: `20261105083000_messaging_foundation.sql`,
`20261105113000_messaging_runtime.sql`, `20261112100000_group_conversation_members.sql`,
`20261112143000_chat_interactions.sql`, `20261112150000_message_delete_window.sql`,
`20261112160000_message_replies.sql`, `20261113100000_profile_customization.sql`,
`20261113120000_chat_sharing_events_emojis.sql`,
`20261113130000_conversation_send_guard.sql`,
`20261113140000_profile_photo_privacy.sql`,
`20261113160000_user_stories.sql`, `20261113170000_story_upload_listing.sql`,
`20261113180000_fix_story_insert_trigger.sql`,
`20261113200000_story_engagement.sql`,
`20261113210000_in_app_notifications.sql`, and
`20261113213000_message_story_reply_immutability.sql`, and
`20261113220000_notifications_read_function_fix.sql`.
It defines profiles/settings,
contacts/blocks, conversations/membership, messages, receipts, reactions, RLS,
restricted RPCs, a member-scoped group roster RPC, a server-only waitlist table,
and local Realtime publication entries. Supabase SSR clients, email
confirmation callback handling, profile editing, private uploads, conversation
events, a searchable Unicode emoji picker, custom emojis, and 24-hour
contact-only Status stories with private viewer lists, quick reactions,
story-reply tracking with immutable reply targets, and private in-app notifications are implemented. The
notification feed covers incoming messages, contact requests, story replies,
and story reactions. The repository now contains 24 migrations, including later
conversation controls, follows, view-once content, story audiences and calls.
The applied status must be verified on each target database.

Direct audio/video screens, WebRTC signaling, and Metered/Coturn ICE
configuration are implemented. Calls still need real end-to-end network tests;
deployed environments need server-side relay settings. Push notifications and
end-to-end encryption require additional infrastructure or implementation and
security review.

## External dependencies and open gates

- A Supabase project and verified schema are required for hosted persistence.
  This work did not contact the configured project or inspect its data.
- Local or production authentication needs `NEXT_PUBLIC_SUPABASE_URL` and a
  publishable key, plus allowed confirmation redirect URLs. Local development
  should use the Supabase CLI stack.
- Shared rate limiting, hosted TURN settings and quota monitoring, push
  delivery, backup recovery, and independently reviewed E2EE are not configured.
