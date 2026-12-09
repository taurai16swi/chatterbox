# Deployment

## Current application

Deploy the Next.js app from `frontend/`. The MVP uses Supabase Auth, PostgREST,
Realtime, and the messaging migrations. The waitlist and narrowly scoped media routes
use the server-only Supabase service key. Hosting access and deployment state
must be verified before assuming a live site exists.

## Local setup

1. Install Node.js compatible with the project's Next.js version.
2. From `frontend/`, install locked dependencies with `npm ci`.
3. Copy `.env.example` to `.env.local` and configure the local Supabase API URL
   and publishable key. Keep the browser URL and server URL pointed at the
   local stack while developing.
4. Set the server-only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the
   same local project when testing the waitlist or privileged media routes.
5. Run `npm run dev` from `frontend/`.
6. Run the checks in [Testing](./TESTING.md).

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are server-only. Do not add a
`NEXT_PUBLIC_` prefix to the service-role key or commit `.env.local`.

The messaging client uses `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; the publishable key is intended for
browser use. Do not put a secret or service-role key in either variable.

## Public demo preparation

- Use a **new, isolated** Supabase project and a separate Vercel project; do
  not reuse the existing linked Vercel project or hosted database without
  verifying their ownership and purpose. Start with no real user data.
- Publish only after setting `NEXT_PUBLIC_SUPABASE_URL` and
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the new project, and the server-only
  `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the same project. The
  URLs must have matching origins. Configure them in Vercel's environment
  settings, not in source, logs, or the browser bundle.
- Set Auth site and redirect URLs to the final HTTPS deployment. Confirm email
  delivery, signup/sign-in and RLS against the isolated project. If the demo
  is publicly accessible, signup is an intentional exposure; configure Auth
  rate limits and abuse controls. Supabase's default email service has limits.
- Set deployment visibility deliberately: a Vercel preview can be protected by
  Vercel Authentication, which may prevent intended users from reaching it.
  The owner has requested a user-accessible demo; do not disable protection on
  any unrelated or existing project. Deploy the current local source, not an
  older Git revision. Never upload local `.env` files, keys, or build caches.
- `METERED_DOMAIN` and `METERED_TURN_API_KEY` are optional server-only settings
  for Metered Open Relay. The API key stays on the server; the authenticated ICE
  route fetches short-lived ICE credentials when a call starts. The route tries
  Metered first, then falls back to coturn when configured with `TURN_URLS` and
  `TURN_SHARED_SECRET`. With neither relay available it returns STUN only, so
  restrictive networks can still fail. Add the Metered settings to the hosting
  provider's secret manager for deployment. The local account and `.env.local`
  are configured; relay-only and two-device network behavior still need testing.
- Vercel Hobby is for personal/non-commercial use and is subject to limits.
  Confirm eligibility and cost with the owner; do not purchase or upgrade.
  Supabase Free has project quotas and can pause after inactivity.

## Production gates

- Provision and verify the Supabase schema and RLS policies through reviewed
  migrations before deploying application features that depend on them.
- Configure environment secrets in the hosting provider's secret manager.
- Configure production authentication URLs, email delivery, and allowed
  confirmation redirects before enabling account registration.
- Add shared rate limiting, privacy notice/retention policy, monitoring, and
  tested database backup/recovery procedures.
- Monitor TURN quota and abuse. Keep relay credentials server-side and
  provision an appropriate signaling authorization model before promising
  reliable calls.
- Do not describe messaging as end-to-end encrypted until E2EE has been
  implemented and independently reviewed.

The checked-in instructions do not prove that cloud resources exist or that a
hosted deployment is configured. Verify both in the relevant dashboards.
