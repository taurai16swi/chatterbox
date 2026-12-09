import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";
import type { CallMediaKind, CallSessionRow } from "@/lib/supabase/database.types";

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { data, error } = await auth.context.supabase
    .from("call_sessions")
    .select("id,conversation_id,caller_id,callee_id,media_kind,status,created_at,accepted_at,expires_at")
    .in("status", ["ringing", "accepted"])
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) return databaseErrorResponse("We could not load calls.");
  return NextResponse.json({ calls: (data ?? []) as CallSessionRow[] });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  const conversationId = typeof body?.conversationId === "string" ? body.conversationId : "";
  const mediaKindValue = body?.mediaKind;
  if (!isUuid(conversationId) || (mediaKindValue !== "audio" && mediaKindValue !== "video")) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Choose an audio or video call." }, { status: 400 });
  }
  const mediaKind: CallMediaKind = mediaKindValue;

  const { data, error } = await auth.context.supabase.rpc("start_direct_call", {
    target_conversation_id: conversationId,
    requested_media_kind: mediaKind,
  });
  if (error?.code === "42501") {
    return NextResponse.json({ error: "CALL_UNAVAILABLE", message: "Calls are available only in active direct chats with an accepted contact." }, { status: 403 });
  }
  if (error?.code === "23505") {
    return NextResponse.json({ error: "CALL_BUSY", message: "There is already a call in this chat." }, { status: 409 });
  }
  if (error?.code === "22023") {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Choose an audio or video call." }, { status: 400 });
  }
  if (error || !data) return databaseErrorResponse("We could not start that call.");
  return NextResponse.json({ call: data as CallSessionRow }, { status: 201 });
}
