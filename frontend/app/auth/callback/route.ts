import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function safeNextPath(value: string | null) {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/app";
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(
          new URL(safeNextPath(request.nextUrl.searchParams.get("next")), request.url),
        );
      }
    } catch {
      // Fall through to a safe sign-in message when local auth is unavailable.
    }
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("notice", "confirmation-failed");
  return NextResponse.redirect(loginUrl);
}
