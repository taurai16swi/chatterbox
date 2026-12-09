"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
  const localEmailInboxUrl = process.env.NEXT_PUBLIC_SUPABASE_LOCAL_EMAIL_INBOX_URL;
  const googleOAuthEnabled = process.env.NEXT_PUBLIC_SUPABASE_GOOGLE_OAUTH_ENABLED === "true";
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [configured] = useState(supabaseConfigured);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    searchParams.get("notice") === "confirmation-failed"
      ? "That confirmation link could not be used. Please sign in or request a new link."
      : "",
  );

  useEffect(() => {
    if (!configured) return;
    let alive = true;
    void createSupabaseBrowserClient().auth.getUser().then(({ data }) => {
      if (alive) {
        if (data.user) router.replace("/app");
      }
    });
    return () => {
      alive = false;
    };
  }, [configured, router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      const supabase = createSupabaseBrowserClient();
      if (mode === "sign-up") {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: displayName.trim() },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/app`,
          },
        });
        if (authError) throw authError;
        if (data.session) {
          router.replace("/app");
          return;
        }
        setNotice(
          localEmailInboxUrl
            ? "Account created. Local Supabase captured the confirmation email; open the inbox below to verify your address, then sign in."
            : "Account created. Check your email to confirm it, then sign in.",
        );
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        router.replace("/app");
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "We could not complete sign in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setError("");
    setBusy(true);

    try {
      const { error: authError } = await createSupabaseBrowserClient().auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/app`,
        },
      });
      if (authError) throw authError;
    } catch (signInError) {
      setError(
        signInError instanceof Error
          ? signInError.message
          : "We could not start Google sign in. Please try again.",
      );
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8F7FF] px-4 py-12 text-[#201A4B]">
      <section className="w-full max-w-md rounded-[2rem] border border-[#E8E5FA] bg-white p-7 shadow-[0_24px_80px_rgba(42,29,111,0.12)] sm:p-10">
        <Link href="/" className="mb-8 inline-flex items-center" aria-label="Chatterbox home">
          <Image src="/brand/chatterbox-logo.svg" alt="Chatterbox" width={190} height={64} priority />
        </Link>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#796FE0]">
          Your conversations, together
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">
          {mode === "sign-in" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#746E92]">
          {mode === "sign-in"
            ? "Sign in to continue to your Chatterbox inbox."
            : "Start with your email. You can choose your ChatterTag after signing in."}
        </p>

        {configured === false && (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
            Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and a publishable key to <code>frontend/.env.local</code> to enable accounts.
          </div>
        )}
        {notice && (
          <p role="status" className="mt-5 rounded-xl bg-[#F1F0FF] p-3 text-sm text-[#4035A5]">
            {notice}{" "}
            {localEmailInboxUrl && notice.startsWith("Account created.") && (
              <a href={localEmailInboxUrl} target="_blank" rel="noreferrer" className="font-semibold underline">
                Open confirmation inbox
              </a>
            )}
          </p>
        )}
        {error && <p role="alert" className="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

        <div className="mt-7">
          <button
            type="button"
            disabled={busy || configured === false || !googleOAuthEnabled}
            onClick={() => void signInWithGoogle()}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#DDD7FF] bg-white px-5 py-3.5 font-semibold text-[#30285D] transition hover:bg-[#F8F7FF] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span aria-hidden="true" className="text-lg font-bold">G</span>
            {busy ? "Please wait…" : "Continue with Google"}
          </button>
          {!googleOAuthEnabled && (
            <p className="mt-2 text-center text-xs text-[#746E92]">
              Google sign-in setup is not complete yet.
            </p>
          )}
          <div className="my-5 flex items-center gap-3 text-xs text-[#918BAA]">
            <span className="h-px flex-1 bg-[#E8E5FA]" />
            <span>or use email</span>
            <span className="h-px flex-1 bg-[#E8E5FA]" />
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === "sign-up" && (
            <label className="block text-sm font-semibold">
              Display name
              <input
                autoComplete="name"
                required
                minLength={1}
                maxLength={80}
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                className="mt-2 w-full rounded-xl border border-[#DDD7FF] bg-white px-4 py-3 font-normal outline-none transition focus:border-[#5B4BDB] focus:ring-2 focus:ring-[#5B4BDB]/15"
              />
            </label>
          )}
          <label className="block text-sm font-semibold">
            Email
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-2 w-full rounded-xl border border-[#DDD7FF] bg-white px-4 py-3 font-normal outline-none transition focus:border-[#5B4BDB] focus:ring-2 focus:ring-[#5B4BDB]/15"
            />
          </label>
          <label className="block text-sm font-semibold">
            Password
            <input
              type="password"
              autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-2 w-full rounded-xl border border-[#DDD7FF] bg-white px-4 py-3 font-normal outline-none transition focus:border-[#5B4BDB] focus:ring-2 focus:ring-[#5B4BDB]/15"
            />
          </label>
          <button
            type="submit"
            disabled={busy || configured === false}
            className="w-full rounded-xl bg-[#5B4BDB] px-5 py-3.5 font-semibold text-white shadow-sm transition hover:bg-[#4939C9] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Please wait…" : mode === "sign-in" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#746E92]">
          {mode === "sign-in" ? "New to Chatterbox?" : "Already have an account?"}{" "}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "sign-in" ? "sign-up" : "sign-in");
              setError("");
            }}
            className="font-semibold text-[#5B4BDB] hover:underline"
          >
            {mode === "sign-in" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#F8F7FF]" />}>
      <LoginForm />
    </Suspense>
  );
}
