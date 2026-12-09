# API

## Existing endpoint

### `POST /api/v1/waitlist`

Accepts the waitlist form's JSON payload and validates it on the server before
inserting into the provisioned `waitlist_signups` table. Request constraints,
response shapes, persistence behavior, and configuration are documented in
[`frontend/docs/waitlist-backend.md`](../frontend/docs/waitlist-backend.md).

The endpoint returns structured client-safe errors and does not expose
database details. A duplicate email receives the same success response as a
new request to avoid disclosing whether an address is registered.

## MVP endpoints

All messaging routes require a valid Supabase session cookie. The server
derives the acting user from that session and uses a request-scoped client so
database Row Level Security remains active.

| Route | Behavior |
|---|---|
| `GET /api/v1/profile` | Return the caller's profile. |
| `PATCH /api/v1/profile` | Update the caller's unique display name and ChatterTag, bio and avatar path. ChatterTags can change once every 30 days. |
| `GET /api/v1/profile/search?q=...` | Search visible profiles by ChatterTag prefix. |
| `GET /api/v1/contacts` | List the caller's accepted contacts. |
| `POST /api/v1/contacts` | Send a request with `{ "toUserId": "uuid" }`. |
| `GET /api/v1/contact-requests` | List pending incoming and outgoing requests. |
| `PATCH /api/v1/contact-requests/{id}` | Accept or decline using `{ "action": "accepted" }` or `{ "action": "declined" }`. |
| `GET /api/v1/notifications` | List the caller's latest 50 message, contact-request, story-reply and story-reaction notifications. |
| `PATCH /api/v1/notifications` | Mark `{ "ids": ["uuid"] }` read, or mark all as read with `{ "all": true }`. |
| `GET /api/v1/conversations` | List the caller's active conversations and summaries. |
| `POST /api/v1/conversations` | Open or create a direct chat with `{ "otherUserId": "uuid" }`, or create a group with `{ "type": "group", "title": "...", "memberIds": ["uuid", "uuid"] }`. Groups include 2–49 accepted contacts plus the creator. |
| `GET /api/v1/conversations/{id}/messages?before=timestamp%7Cuuid` | Load up to 50 messages; a cursor is returned when more history exists. |
| `POST /api/v1/conversations/{id}/messages` | Persist text, stickers, a one-time location, view-once text/media, an optional reply, and/or a validated attachment. Normal attachments go in the caller's conversation folder; view-once images/videos use a private upload bucket. Both are capped at 10 MiB. Story replies are restricted to the story author's active direct chat. |
| `POST /api/v1/conversations/{id}/messages/{messageId}/view-once` | Consume the caller's single view of a view-once message and return its private text or a short-lived media URL. Each active recipient gets one open; content expires within seven days. |
| `POST /api/v1/presence` | Update the caller's active state for a browser session. |
| `GET /api/v1/conversations/{id}/presence` | Return other active participants' online/offline state only when their online visibility allows it. |
| `POST /api/v1/conversations/{id}/events` | Create and share an event in the conversation with a name, date/time, optional location and details. |
| `PATCH /api/v1/conversations/{id}/messages/{messageId}` | Edit or soft-delete your own message from the last 15 minutes with `{ "action": "edit", "body": "..." }` or `{ "action": "delete" }`. Deleted text is replaced with “Message deleted.” |
| `POST /api/v1/conversations/{id}/messages/{messageId}/reactions` | Add a built-in or custom emoji reaction with `{ "reaction": "👍" }` or a custom emoji ID. |
| `DELETE /api/v1/conversations/{id}/messages/{messageId}/reactions` | Remove your reaction using a JSON `{ "reaction": "👍" }` body. |
| `POST /api/v1/messages/receipts` | Update delivery/read state for `{ "messageIds": ["uuid"], "read": true }`. |
| `POST /api/v1/auth/logout` | Sign out the caller's session. |
| `GET /api/v1/custom-emojis` | List available custom emojis. |
| `POST /api/v1/custom-emojis` | Register an uploaded emoji image (up to 512 KiB) with a unique name for the caller. |
| `GET /api/v1/stories` | List unexpired stories shared by the caller and accepted contacts, with media URLs that expire with each story. |
| `POST /api/v1/stories` | Create a text or media status. Upload media to the caller's `user-stories` folder first; accepted media types are JPG, PNG, WebP, AVIF, MP4 and WebM, up to 10 MiB. Stories expire 24 hours after the server accepts them. |
| `DELETE /api/v1/stories/{storyId}` | Delete one of the caller's stories before expiration. |
| `POST /api/v1/stories/{storyId}/views` | Record the caller's view once for an active story they can access. |
| `POST /api/v1/stories/{storyId}/reactions` | Toggle or change one quick reaction (`❤️`, `😂`, `🔥`, `👏`, `👍`, `🥰`, `😮`, `🎉`) on a contact's active story. |

The browser subscribes to message and reaction inserts or updates through
Supabase Realtime and reloads the authorized message page. The database and
message API remain the source of truth.
The browser also subscribes to notifications addressed to the current user and
refreshes the private notification list every 30 seconds as a reconnect
fallback. Database triggers create notification records; clients can only read
their own and mark them read through an authenticated RPC.
Group-message responses include the sender's display name, loaded through a
roster RPC that returns active participant names only to conversation members.
Message responses include a quoted reply preview when the message references
another message in the same conversation.
Active status expires after missed heartbeats and is hidden according to each
profile's online-visibility and last-seen settings. Shared locations are a
single location snapshot; they do not track movement. View-once media URLs are
server-signed only after a recipient consumes their view, and the database
keeps the content outside the normal message row.

## Authentication and authorization contract

Never accept a `userId` supplied in JSON as identity. User-scoped database
operations use a request-scoped Supabase client so RLS remains active, not the
service-role client. Request bodies are capped at 16 KiB before JSON parsing.

JSON errors use `{ "error": "CODE", "message": "..." }`. Invalid input
returns `400`, missing sessions return `401`, denied operations return `403`,
unavailable records return `404`, uniqueness conflicts return `409`, and
database/configuration failures return a generic `503`. Do not expose database
errors, tokens, or secrets.

## Profiles, media and events

Profile avatars are stored in a private bucket. API responses include an
expiring signed URL only when the owner's profile-photo visibility setting and
the viewer's contact/block relationship allow it. The UI renders the image as
a circular, centered crop. Chat attachments use private conversation-scoped
storage; message responses include short-lived signed URLs. Common images and
MP4/WebM clips preview inline, and other files are served as downloads. Chat
attachments are limited to 10 MiB.

Events appear as cards in the conversation timeline. Custom emoji images are
intentionally public so signed-in users can render the same emoji; only the
owner can upload them, and each image is limited to 512 KiB.

Status stories can contain up to 280 characters of text and optional private
photo/video media. Only accepted contacts can read an active story; users who
have blocked either participant are excluded. Database policies hide stories
after 24 hours, and signed media URLs are capped at the remaining lifetime.
Viewers can reply by opening the author's direct chat or toggle a quick reaction. Authors
can see the viewer list and reactions for active stories and delete early;
viewers cannot inspect other people's view or reaction records.

## Current feature status

| Feature | Status |
|---|---|
| Group member management | Implemented for group owners and admins. |
| Message edit/delete API routes | Implemented for the sender's own messages during the 15-minute edit window. |
| Emoji reactions | Implemented with per-user toggles and live message refresh. |
| Message replies | Implemented in direct and group chats; reply targets stay inside the conversation. |
| Attachments | Implemented for images, files and short videos up to 10 MiB. |
| Presence | Implemented with session heartbeats and profile visibility checks. |
| Stickers and locations | Standard/custom emoji stickers and one-time location snapshots in chat. |
| View-once messages | Text, images and videos can be opened once per recipient; private payloads expire within seven days. |
| Conversation events | Create and share events in direct and group chats. |
| Emojis | Search and browse hundreds of standard emojis in the composer or use them as reactions; create and use custom image emojis too. |
| Status stories | Create text/photo/video statuses for accepted contacts, see active-story viewers, send one-tap reactions, reply in chat, and delete early. |
| Notifications | In-app unread feed for messages, contact requests, status replies and status reactions; clicks open the related app view. |
| Audio/video calls | Direct-call session/signaling routes and Metered/Coturn ICE configuration implemented; real-network verification and deployment secrets remain. |
| End-to-end encryption | Not implemented or independently reviewed. |

Realtime subscriptions are defined in the local migrations; hosted
configuration and access policies still need deployment verification.
The presence and view-once features require
[`20261119130000_presence_stickers_locations_view_once.sql`](../supabase/migrations/20261119130000_presence_stickers_locations_view_once.sql)
to be applied. The view-once media route also requires the server-only
`SUPABASE_SERVICE_ROLE_KEY` configuration.
