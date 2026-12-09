# Implementation progress

> Current note (2026-12-05): this document includes historical phase reports.
> The repository now contains 24 migrations and direct-call screens and signaling.
> See `CALLS_AND_SHARING.md` and `TESTING.md` for current limitations; do not
> infer that calls or all hosted migrations have been verified.

## Phase 1 — Repository audit

**Status:** Complete.

- Confirmed the product code is a Next.js 16 / React 19 / strict TypeScript app
  under `frontend/`.
- Confirmed the existing product behavior is a branded landing page and
  waitlist flow.
- Preserved the existing waitlist implementation and added a credential-free
  `frontend/.env.example`.
- No Supabase or other live service was contacted.

## Phase 2 — Backend architecture and database foundation

**Status:** Local schema, API routes, MVP screens, and security design complete.

- Added the messaging foundation migration for profiles/settings, blocks,
  contacts, conversations/membership, messages, receipts, reactions, and RLS.
- Added restricted profile-search and conversation-creation RPCs, plus an
  auth-user profile/settings trigger and safe backfill for existing users.
- Conversation creation only permits accepted contacts. Group chats can be
  created with a name and 2–49 selected contacts; adding/removing members and
  group administration remain unimplemented.
- Added server-assigned message/contact-request timestamps and status,
  receipt monotonicity checks, and message immutability/edit-window triggers.
- Added session-based Supabase SSR clients and authenticated API routes for
  profiles, search, contacts, contact requests, direct and group conversations,
  messages, receipts, and sign-out.
- Added email/password sign-up and sign-in, confirmation callback, profile
  setup, contact search/approval, direct and group chats, and message
  history/realtime UI with group sender names, emoji reactions, and message
  edits or soft deletes during the 15-minute edit window.
- Added profile customization, private chat uploads, conversation events, and
  custom emojis. Added private 24-hour Status stories for accepted contacts,
  with text or 10 MiB photos/videos, early deletion, and reply-to-chat.
- Added an in-app notification center for new messages, contact requests,
  story replies and story reactions, with unread counts, read controls,
  Realtime updates and polling fallback.
- Added story-reply message references validated against the active story and
  its author's direct conversation. Later work added group controls and call
  screens/signaling; push delivery and end-to-end encryption remain open.

## Phase 3 — Local database validation

**Historical status (2026-11-13):** The original seventeen migrations were applied to the user's local
Supabase stack. Read-only queries confirmed the expected tables, unique-name
index, private buckets and configured file limits. No hosted project was
contacted.

- Added `backend/tests/run-postgres-integration.mjs` and SQL bootstrap/test
  fixtures. The runner requires the pre-cached Supabase PostgreSQL image,
  starts it with `--network none`, publishes no ports, and removes the
  container. Test data is rolled back in a transaction.
- The checked-in runner applies every migration to a disposable PostgreSQL
  container with networking disabled, then runs the three-user RLS fixtures.
- The disposable PostgreSQL integration runner could not start in this feature
  pass because the shell was denied access to Docker Desktop's named pipe. The
  local Supabase CLI applied the feature migrations directly to the running
  development stack.

### Phase 3 verification

- `npm test` from `frontend/`: passed (33 tests, including migration source
  checks and waitlist behavior).
- `npm run lint` from `frontend/`: passed.
- `npx tsc --noEmit` from `frontend/`: passed.
- `GET http://127.0.0.1:3000/app`: HTTP 200; unauthenticated story API requests
  return HTTP 401.
- An authenticated end-to-end upload/event/story flow still needs exercising
  with local test accounts.
- `npm run lint` from `frontend/`: passed after configuring Tailwind PostCSS.
- `npx tsc --noEmit` from `frontend/`: passed.
- `npm run build -- --webpack` from `frontend/`: webpack compilation and
  TypeScript passed; static page generation stopped when a Next.js worker was
  denied permission to create a generated `.next` directory.

## Feature status

| Area | Status |
|---|---|
| Branded landing page and waitlist | Implemented |
| Email/password authentication | Implemented; local Auth configuration and email confirmation still need an end-to-end run |
| Profiles and ChatterTags | Setup, visibility-aware search and the profile editor implemented |
| Profile customization | Circular photo upload, bio, case-insensitive unique display names, and 30-day ChatterTag cooldown implemented |
| Contacts | Search, requests, accept/decline, and contacts list implemented |
| Direct conversations | Create/open and conversation list implemented |
| Persisted/realtime messaging | Message API, history, receipts, and Realtime refresh implemented |
| Group chats | Create with 2–49 accepted contacts, show active member names, and send/receive messages; post-creation member administration remains pending |
| Message interactions | Emoji reactions and sender edit/soft-delete for 15 minutes implemented |
| Message replies | Reply action, quoted context, and same-conversation target validation implemented |
| Media | Images, files and MP4/WebM video attachments up to 10 MiB; private conversation-scoped storage |
| Conversation events | Create and share events in direct and group chat timelines |
| Emojis | Search/browse a large categorized Unicode set in chat and reactions; upload custom emojis up to 512 KiB |
| Status updates | Contact-only 24-hour text/photo/video stories, viewer list, quick emoji reactions, chat replies and early delete |
| Notifications | In-app alerts for messages, contact requests, story replies and reactions; unread/read controls and Realtime refresh implemented |
| Privacy controls | Pending UI for account-level preferences |
| Audio/video calls | Screens, signaling and Metered/Coturn ICE configuration implemented; real-network verification and deployed TURN secrets pending |
| End-to-end encryption | Not implemented; required before public launch |

## Migration and security status

- Historically, seventeen migrations were applied to the user's local Supabase
  stack. Read-only queries verified the feature tables, unique-name index and
  storage limits/privacy settings.
- The disposable PostgreSQL integration runner could not start because the
  shell was denied access to Docker Desktop's named pipe. Local CLI migration,
  lint, type checks and unit tests passed.
- Hosted schema compatibility and actual deployment privileges remain
  unverified.
- No migration has been applied to a hosted database. Metered Open Relay was
  configured in the local frontend environment; no hosted app or database
  settings were changed.
- External configuration remains pending: production auth URLs/keys/callbacks,
  email delivery, Realtime publication, hosted storage setup, shared rate
  limiting, and hosted TURN secrets and quota controls.
- Production gaps include backup/recovery verification and independently
  reviewed E2EE. No hosted changes were made.

## Next recommended step

Exercise notifications, profile visibility, upload, event, custom-emoji,
story-view and story-reaction flows with two local Auth users. Keep testing on the local
Supabase stack; no hosted project was connected or migrated.
