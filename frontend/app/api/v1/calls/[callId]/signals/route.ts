import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";
import type { CallSignalRow } from "@/lib/supabase/database.types";
import { isSignalPayload } from "@/lib/supabase/call-signal";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ callId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { callId } = await params;
  if (!isUuid(callId)) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "That call is invalid." }, { status: 400 });
  }
  const { data, error } = await auth.context.supabase
    .from("call_signals")
    .select("id,call_id,sender_id,signal_type,payload,created_at")
    .eq("call_id", callId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) return databaseErrorResponse("We could not load call setup data.");
  return NextResponse.json({ signals: (data ?? []) as CallSignalRow[] });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ callId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { callId } = await params;
  // Keep this below the database's 100,000-byte JSONB ceiling, while
  // allowing normal SDP offers larger than the default 16 KiB limit.
  const body = await readJsonBody(request, 96_000);
  const signalType = typeof body?.signalType === "string" ? body.signalType : "";
  const payload = body?.payload;
  if (!isUuid(callId) || !isSignalPayload(payload, signalType)) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "That call signal is invalid." }, { status: 400 });
  }

  const { data, error } = await auth.context.supabase
    .from("call_signals")
    .insert({
      call_id: callId,
      sender_id: auth.context.user.id,
      signal_type: signalType as CallSignalRow["signal_type"],
      payload,
    })
    .select("id,call_id,sender_id,signal_type,payload,created_at")
    .single();
  if (error?.code === "42501") {
    return NextResponse.json({ error: "CALL_UNAVAILABLE", message: "That call is no longer available." }, { status: 404 });
  }
  if (error) return databaseErrorResponse("We could not send call setup data.");
  return NextResponse.json({ signal: data }, { status: 201 });
}
