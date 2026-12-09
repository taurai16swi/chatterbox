import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";
import type { CallMediaKind, CallSessionRow } from "@/lib/supabase/database.types";

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { data, error } = await auth.context.supabase
    .from("call_sessions")
    .select("id,conversation_id,conference_id,caller_id,callee_id,media_kind,status,created_at,accepted_at,expires_at")
    .in("status", ["ringing", "accepted"])
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return databaseErrorResponse("We could not load calls.");
  return NextResponse.json({ calls: (data ?? []) as CallSessionRow[] });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  const conversationId = typeof body?.conversationId === "string" ? body.conversationId : "";
  const mediaKindValue = body?.mediaKind;
  const participantIds = body?.participantIds;
  const conferenceIdValue = body?.conferenceId;
  if (!isUuid(conversationId) || (mediaKindValue !== "audio" && mediaKindValue !== "video")) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Choose an audio or video call." }, { status: 400 });
  }
  const mediaKind: CallMediaKind = mediaKindValue;

  if (participantIds !== undefined) {
    if (conferenceIdValue !== undefined && conferenceIdValue !== null && !isUuid(conferenceIdValue)) {
      return NextResponse.json({ error: "INVALID_INPUT", message: "That group call is invalid." }, { status: 400 });
    }
    const members = Array.isArray(participantIds) ? participantIds : [];
    const normalizedIds = members.filter(isUuid).map((id) => id.toLowerCase());
    if (normalizedIds.length < 1 || normalizedIds.length > 7
      || normalizedIds.length !== members.length || new Set(normalizedIds).size !== normalizedIds.length
      || normalizedIds.includes(auth.context.user.id.toLowerCase())) {
      return NextResponse.json({ error: "INVALID_INPUT", message: "Choose up to seven different group members." }, { status: 400 });
    }
    const { data, error } = await auth.context.supabase.rpc("start_group_calls", {
      target_conversation_id: conversationId,
      requested_callee_ids: normalizedIds,
      requested_media_kind: mediaKind,
      requested_conference_id: typeof conferenceIdValue === "string" ? conferenceIdValue : null,
    });
    if (error?.code === "42501") {
      return NextResponse.json({ error: "CALL_UNAVAILABLE", message: "Only active group members can start or add people to this call." }, { status: 403 });
    }
    if (error?.code === "23505") {
      return NextResponse.json({ error: "CALL_BUSY", message: error.message.includes("already a group call") ? "There is already a group call in this chat." : "A selected member is already in a call in this group." }, { status: 409 });
    }
    if (error?.code === "22023") {
      return NextResponse.json({ error: "INVALID_INPUT", message: error.message }, { status: 400 });
    }
    if (error || !data) return databaseErrorResponse("We could not start that group call.");
    return NextResponse.json({ calls: data as CallSessionRow[] }, { status: 201 });
  }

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
