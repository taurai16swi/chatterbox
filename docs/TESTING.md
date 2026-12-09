# Testing

## Current checks

Run commands from `frontend/`:

```powershell
npm test
npm run test:database
npm run build
npm run test:smoke
npm run lint
npx tsc --noEmit
npm run build
```

The automated suite covers waitlist validation, migration source assertions,
and request behavior. Migration source assertions check RLS coverage,
authenticated conversation creation, and non-destructive transactional
structure; they are not a SQL parser or a substitute for PostgreSQL/RLS
integration tests. `npm run test:database` applies all migrations and runs
three-user integration assertions in a disposable container from the locally
cached Supabase PostgreSQL image. It uses `--network none`, publishes no ports,
rolls back test fixtures, and removes its test container. The runner never
pulls an image and never contacts a hosted service.

## Current verification (2026-12-05)

- Production build and TypeScript compilation passed; targeted lint passed.
- Forty-two unit/source tests passed, including SDP size limits and call-state
  race regressions.
- All 24 migrations and authenticated three-user RLS fixtures passed in an
  isolated PostgreSQL container with mocked Auth/Storage components.
- Local authenticated smoke passed: Realtime ringing/acceptance notifications,
  call creation, a large offer, answer, outsider denial, hangup and cleanup.
  Explicit Realtime session authentication was required.
- Two disposable authenticated Chrome sessions on one computer completed
  repeated local voice calls in both directions. Each received and played the
  other peer's distinct synthetic tone, as confirmed by inbound RTP and audio
  analysis. Mute/unmute and hangup/track cleanup passed. This was not a human
  microphone, physical speaker, two-device, TURN, Android or hosted test.
- Full-repository lint timed out; targeted lint passed.

## Historical verification (2026-11-13)

These results describe an earlier pass, not the current release. See
`CALLS_AND_SHARING.md` for the current call test and deployment gaps.

- `npm test`: passed (33 tests).
- `npm run lint`: passed.
- `npx tsc --noEmit`: passed.
- All seventeen migrations applied to the local Supabase stack. Read-only queries
  verified private profile/chat/story buckets, the story 10 MiB limit, the
  custom-emoji size limit, feature tables and the unique display-name index.
- `GET http://127.0.0.1:3000/app`: HTTP 200. Unauthenticated story API reads
  and creates return HTTP 401 as expected.
- `npm run test:database` could not start because the shell was denied access to
  Docker Desktop's named pipe. Authenticated end-to-end story uploads were not
  exercised. The view/reaction flow also needs a run with local test accounts.
  No hosted service was contacted.
- The last production build attempt (2026-11-12) compiled and type-checked but
  stopped during static page generation when a Next.js worker was denied
  permission to create a generated `.next` directory.

The local-only `test:smoke` requires a production build, matching loopback
Supabase URLs and local keys. It creates three disposable users and a contact,
checks authenticated call signaling and outsider denial, and cleans them up.
Never point it at a hosted database. It is not a browser or media test.

The integration runner can verify migration syntax/execution, schema objects,
foreign keys, triggers, security-definer search paths, grants, and RLS behavior
for separate authenticated identities. Current checks do not verify hosted
schema compatibility, Auth email flows, Realtime delivery, or production
configuration.

## Future coverage

Add unit and integration coverage with each feature. Before production,
include multi-user authorization and RLS tests, authenticated API tests,
realtime reconnect/deduplication tests, private media access tests, and
browser-level tests for critical flows. Use a dedicated non-production
Supabase project for integration tests; do not use real personal data.
