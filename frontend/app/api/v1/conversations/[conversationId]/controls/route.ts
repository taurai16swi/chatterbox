import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ conversationId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { conversationId } = await params;
  if (!isUuid(conversationId)) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "That conversation is invalid." }, { status: 400 });
  }

  const [memberResult, conversationResult] = await Promise.all([
    auth.context.supabase.from("conversation_members")
      .select("muted_until,archived_at,cleared_at")
      .eq("conversation_id", conversationId).eq("user_id", auth.context.user.id).is("left_at", null).maybeSingle(),
    auth.context.supabase.from("conversations")
      .select("message_expiry_seconds,incognito_mode")
      .eq("id", conversationId).maybeSingle(),
  ]);
  if (memberResult.error || conversationResult.error) return databaseErrorResponse("We could not load chat controls.");
  if (!memberResult.data || !conversationResult.data) {
    return NextResponse.json({ error: "CONVERSATION_NOT_FOUND", message: "That conversation is unavailable." }, { status: 404 });
  }
  return NextResponse.json({
    muted: memberResult.data.muted_until === "infinity" || (memberResult.data.muted_until !== null && Date.parse(memberResult.data.muted_until) > Date.now()),
    archived: memberResult.data.archived_at !== null,
    clearedAt: memberResult.data.cleared_at,
    messageExpirySeconds: conversationResult.data.message_expiry_seconds,
    incognitoMode: conversationResult.data.incognito_mode,
  });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { conversationId } = await params;
  const body = await readJsonBody(request);
  if (!isUuid(conversationId) || typeof body?.action !== "string") {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a valid chat setting." }, { status: 400 });
  }

  let error: { code?: string } | null = null;
  if (body.action === "mute" && typeof body.muted === "boolean") {
    ({ error } = await auth.context.supabase.rpc("set_conversation_muted", {
      target_conversation_id: conversationId,
      requested_muted: body.muted,
    }));
  } else if (body.action === "archive" && typeof body.archived === "boolean") {
    ({ error } = await auth.context.supabase.rpc("set_conversation_archived", {
      target_conversation_id: conversationId,
      requested_archived: body.archived,
    }));
  } else if (body.action === "clear") {
    ({ error } = await auth.context.supabase.rpc("clear_conversation_history", {
      target_conversation_id: conversationId,
    }));
  } else if (body.action === "behavior" && typeof body.incognitoMode === "boolean" &&
      (body.messageExpirySeconds === null || (typeof body.messageExpirySeconds === "number" && Number.isInteger(body.messageExpirySeconds)))) {
    ({ error } = await auth.context.supabase.rpc("set_conversation_message_behavior", {
      target_conversation_id: conversationId,
      requested_expiry_seconds: body.messageExpirySeconds as number | null,
      requested_incognito_mode: body.incognitoMode,
    }));
  } else {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Those chat settings are invalid." }, { status: 400 });
  }

  if (error) {
    if (error.code === "42501") return NextResponse.json({ error: "CONVERSATION_NOT_FOUND", message: "That conversation is unavailable." }, { status: 404 });
    if (error.code === "22023") return NextResponse.json({ error: "INVALID_INPUT", message: "Choose an expiry between one hour and one year." }, { status: 400 });
    return databaseErrorResponse("We could not update chat controls.");
  }
  return NextResponse.json({ saved: true });
}
