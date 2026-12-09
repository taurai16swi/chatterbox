import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ conversationId: string; userId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId, userId } = await params;
  const body = await readJsonBody(request);
  const role = body?.role;
  if (!isUuid(conversationId) || !isUuid(userId) || (role !== "admin" && role !== "member")) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose a valid group role." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("set_group_member_role", {
    target_conversation_id: conversationId,
    target_user_id: userId,
    requested_role: role,
  });
  if (error) {
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "GROUP_SETTINGS_UNAVAILABLE", message: "Only the group owner can change admin roles." },
        { status: 403 },
      );
    }
    return databaseErrorResponse("We could not change that member's role.");
  }
  return NextResponse.json({ role: data });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string; userId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId, userId } = await params;
  if (!isUuid(conversationId) || !isUuid(userId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That group member is invalid." },
      { status: 400 },
    );
  }

  const { error } = await auth.context.supabase.rpc("remove_group_member", {
    target_conversation_id: conversationId,
    target_user_id: userId,
  });
  if (error) {
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "GROUP_SETTINGS_UNAVAILABLE", message: "Your group role cannot remove that member." },
        { status: 403 },
      );
    }
    return databaseErrorResponse("We could not remove that member.");
  }
  return NextResponse.json({ removed: true });
}
