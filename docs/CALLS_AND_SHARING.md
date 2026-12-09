# Calls, privacy and sharing

## Calls

Direct chats have audio/video WebRTC screens and Supabase-backed call sessions,
signals and Realtime. The call signal endpoint accepts at most 96,000 bytes of
JSON and at most 80,000 UTF-8 bytes of SDP; every other messaging JSON endpoint
retains its default 16 KiB limit. A Connected label now requires a connected
peer connection, not merely an SDP answer. Realtime is authenticated before
subscription, with polling fallback for call state and signaling; an audio-enable
button is shown if autoplay is blocked. Local authenticated signaling and
Realtime events passed smoke tests. Two isolated authenticated Chrome sessions
on one computer successfully exchanged distinct synthetic audio in both call
directions; playback, mute/unmute, hangup and track cleanup were checked. This
was not a real-microphone, physical-speaker, two-device or TURN network test.

The ICE endpoint requires a signed-in user. It can fetch relay credentials
through Metered Open Relay using the server-only `METERED_DOMAIN` and
`METERED_TURN_API_KEY` settings, or use coturn with the server-only `TURN_URLS`
(comma-separated `turn:`/`turns:` URLs) and `TURN_SHARED_SECRET`. Metered is
tried first; coturn is the fallback. Keep the Metered API key and coturn shared
secret out of `NEXT_PUBLIC_` variables and source archives. With no usable TURN
configuration the endpoint returns STUN only, so restrictive networks can still
fail. A local Metered account and `.env.local` are configured, but relay
connectivity has not been tested on external networks. Monitor the provider's
quota and add shared rate limits and abuse controls before a public launch.

The local frontend's existing configuration was found to mix a loopback public
Supabase URL with a hosted server-only URL. The admin client now fails closed
on this mismatch; local privileged media and waitlist routes may return 503
until URLs and corresponding keys are deliberately aligned to the same project.
Do not copy hosted keys into a local share.

## Offline and same LAN

A direct WebRTC media path can sometimes stay on the local network, but this
app still needs its configured Supabase Auth, API and Realtime signaling to
start and manage calls. Default STUN is internet-hosted. True offline calls
are not implemented. Same-LAN without internet requires a reachable locally
hosted backend, secure origins/trusted HTTPS certificates on each device,
discovery and signaling, and real two-device tests. Browsers generally require
HTTPS or localhost to grant microphone access. This is separate from TURN,
which is a relay rather than an offline solution.

## Security and release

Messages and stored media are not end-to-end encrypted; service/database
operators may have access. Android's secure-window screenshot protection does
not provide E2EE or prevent photographing a screen. The Android main manifest
blocks cleartext; only debug builds permit it. Supply an HTTPS `chatterboxUrl`
for release: the default HTTP emulator URL will not load in a release build.
Validate the merged release manifest and test on device before distribution.
Before launch, complete a privacy notice, retention/deletion and account
removal, shared rate limits, abuse controls, backup/restore drills, independent
security review, and the intended E2EE design. Review privileged service-role
media paths and signed URL lifetimes with targeted authorization tests.

## Share safely

Use the project's `scripts/create-share.ps1` to produce a source-only ZIP in a
new path outside the repository. It excludes environment files except example
files, dependencies, Git metadata, caches/build output, local Supabase state,
snippets, backup files and APKs. Review the ZIP's contents and source for
secrets or personal data before sharing; filtering filenames cannot guarantee
a secret-free archive. Never send the original ZIP with local environment files.
If any exposed value is a live credential, rotate it with its provider: cleaning
a new ZIP cannot revoke copies already sent.
