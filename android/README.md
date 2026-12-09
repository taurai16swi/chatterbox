# Chatterbox Secure for Android

This small Android WebView app opens Chatterbox and uses Android's secure-window flag while an incognito chat or view-once item is open. Android then blocks normal screenshots, screen recording, and recent-app thumbnails for that app window.

## Run on the Android Studio emulator

1. Start local Supabase and the Chatterbox frontend from the repository's PowerShell terminal.
2. Forward the local web and Supabase ports to the emulator:

   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:3000 tcp:3000
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:55421 tcp:55421
   ```

3. Open the `android` folder in Android Studio and run the `app` configuration on the emulator.

The default app URL is `http://127.0.0.1:3000/app`, which works in the emulator when the port reverse above is active. For a hosted build, pass `-PchatterboxUrl=https://your-domain.example/app` to Gradle. Debug builds alone permit cleartext for local development. Release builds block cleartext traffic, so pass a hosted HTTPS URL for release; a release configured with the default HTTP URL will not load. A hosted HTTPS URL is required for audio and video calls on mobile.

The WebView keeps its own sign-in session, so sign in once inside the Android app. Browser sessions are not shared with the native app.

## Limits

The name “Chatterbox Secure” refers to limited screenshot protection, not end-to-end encryption. Messages and stored media are not end-to-end encrypted. Screenshot blocking only applies inside this Android app while the web page reports a sensitive screen. Chrome and desktop browsers cannot enforce it. No app can prevent a person from photographing the display with another device; the web UI adds a visible account/time watermark as a deterrent.
