import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/request";

export async function POST() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { error } = await auth.context.supabase.auth.signOut();
  if (error) {
    return NextResponse.json(
      { error: "SIGN_OUT_FAILED", message: "Could not sign out. Please try again." },
      { status: 503 },
    );
  }
  return NextResponse.json({ ok: true });
}
