import { NextResponse } from "next/server";
import { getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  if (!body || !isUuid(body.sessionId) || typeof body.active !== "boolean") {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That presence update is invalid." },
      { status: 400 },
    );
  }

  const { error } = await auth.context.supabase.rpc("upsert_my_presence", {
    requested_session_id: body.sessionId,
    requested_active: body.active,
  });
  if (error) {
    return NextResponse.json(
      { error: "PRESENCE_UNAVAILABLE", message: "Your active status could not be updated." },
      { status: 503 },
    );
  }
  return NextResponse.json({ ok: true });
}
