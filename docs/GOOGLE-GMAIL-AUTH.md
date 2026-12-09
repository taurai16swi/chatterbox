# Google sign-in and Gmail confirmations

Chatterbox supports two separate Google integrations:

- Google OAuth lets a user sign in with their Google account. It requests the standard sign-in identity and does not request access to a user's Gmail mailbox.
- Gmail SMTP sends Chatterbox confirmation messages to the email address used to sign up.

Both integrations need credentials from the account owner. Keep those credentials in local ignored files; do not paste them into chat or commit them.

## 1. Create Google OAuth credentials

In Google Cloud Console, create an OAuth client with application type **Web application**. Add the exact authorized JavaScript origin used by the frontend. This workspace currently opens at `http://localhost:3000`; add another local origin only if you run the frontend there.


Add this authorized redirect URI. It must match exactly:

```text
http://127.0.0.1:55421/auth/v1/callback
```

Copy the client ID and client secret into `supabase/.env.local`, using `supabase/.env.example` as the template. That local file is ignored by Git.

In `supabase/config.toml`, change `[auth.external.google]`'s `enabled = false` to `enabled = true`. In `frontend/.env.local`, add:

```dotenv
NEXT_PUBLIC_SUPABASE_GOOGLE_OAUTH_ENABLED=true
```

The sign-in button then sends users through Supabase and back to Chatterbox at `/auth/callback`.

An External OAuth app starts in Testing mode. Only Google accounts listed under **Audience → Test users** can sign in. Add MVP testers there; publishing for wider access may require Google's verification.

## 2. Send confirmation emails through Gmail

Use a Gmail App Password for SMTP, not the account's regular password. Google requires 2-Step Verification for App Passwords. Put the Gmail address and App Password in the matching entries in `supabase/.env.local`. Use the same Gmail address for the SMTP username and sender address.

In `supabase/config.toml`, enable `[auth.email.smtp]` by removing the comment markers from the Gmail block. Then change `[local_smtp]`'s `enabled = true` to `enabled = false`. This switches confirmation delivery away from the local Mailpit capture inbox and through Gmail SMTP (`smtp.gmail.com`, port 587).

Email confirmation stays enabled in the local Auth configuration. With Gmail SMTP active, Supabase sends signup confirmations to the address entered on the signup form.

## 3. Restart local Supabase

After changing the config and local credentials, run these commands from `C:\Users\taura\chatterbox` in the VS Code terminal:

```powershell
& '.\frontend\node_modules\.bin\supabase.cmd' stop
& '.\frontend\node_modules\.bin\supabase.cmd' start
```

Then restart the frontend dev server so it reads `NEXT_PUBLIC_SUPABASE_GOOGLE_OAUTH_ENABLED=true`. Test Google sign-in and email confirmation with an address you control.

For a deployed app, configure the same Google client in hosted Supabase Auth, add the hosted app URL to Supabase's redirect allow-list, and use the hosted Supabase callback URL in Google Cloud. Local URLs above only work on this development machine.
