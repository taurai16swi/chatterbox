import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";
import type { CallSessionRow } from "@/lib/supabase/database.types";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ callId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { callId } = await params;
  const body = await readJsonBody(request);
  const action = typeof body?.action === "string" ? body.action : "";
  if (!isUuid(callId) || !["accept", "decline", "end"].includes(action)) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a valid call action." }, { status: 400 });
  }

  const { data, error } = await auth.context.supabase.rpc("respond_to_call", {
    target_call_id: callId,
    requested_action: action as "accept" | "decline" | "end",
  });
  if (error?.code === "42501") {
    return NextResponse.json({ error: "CALL_UNAVAILABLE", message: "That call is no longer available." }, { status: 404 });
  }
  if (error?.code === "22023") {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a valid call action." }, { status: 400 });
  }
  if (error || !data) return databaseErrorResponse("We could not update that call.");
  return NextResponse.json({ call: data as CallSessionRow });
}
