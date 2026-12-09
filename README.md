# Chatterbox

Chatterbox is a BuildCore Technologies Limited project using the tagline
“Messaging, Made Simple.” The Next.js app now includes the branded landing page
and waitlist plus an MVP messaging experience: email/password accounts,
ChatterTag profiles, contact requests, direct conversations, persisted messages,
and Realtime updates. Profile editing, circular photos, group chats, 10 MiB
file sharing, conversation events, and custom emojis are also implemented.
The chat composer now includes a searchable, categorized emoji picker with
hundreds of standard emojis, custom emojis, and quick-reaction choices. 24-hour
contact-only Status stories are also implemented, with text, private
photo/video uploads, chat replies, viewer lists and quick emoji reactions. An
in-app notification center covers incoming messages, contact requests, story
replies and story reactions. Direct audio/video call screens and WebRTC signaling
are implemented, but require end-to-end testing and appropriate infrastructure.
Push delivery and end-to-end encryption remain outside this MVP.

## Project layout

- `frontend/` — Next.js 16 / React 19 application, waitlist route, and tests.
- `backend/` — local PostgreSQL integration fixtures and test runner.
- `docs/` — architecture, database, security, API, deployment, testing, and
  implementation progress.

## Local development

1. Install Node.js and npm.
2. Change to `frontend/` and run `npm ci`.
3. Start the local Supabase stack from the repository root with
   `npx --prefix frontend supabase start` (Docker Desktop must be running).
4. Copy `frontend/.env.example` to `frontend/.env.local`. Use the local API URL
   and publishable key from `supabase status`; set the server-only local URL and
   service key only if you want to test the waitlist endpoint.
5. Run `npm run dev` from `frontend/`.

Never commit `.env.local` or expose `SUPABASE_SERVICE_ROLE_KEY` to browser
code. If a ZIP containing a live credential was shared, rotate that credential;
removing it from a new ZIP does not invalidate the original. Keep local development pointed at the local Supabase stack. See
[Deployment](docs/DEPLOYMENT.md) for requirements and limitations.

## Checks

Run from `frontend/`:

```powershell
npm test
npm run test:database
npm run lint
npx tsc --noEmit
npm run build
```

## Status and documentation

See [implementation progress](docs/IMPLEMENTATION_PROGRESS.md) for completed
work, verification results, and remaining launch blockers. No hosted Supabase
project has been contacted or modified.
