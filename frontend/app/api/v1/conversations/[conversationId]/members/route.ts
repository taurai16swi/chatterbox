import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId } = await params;
  if (!isUuid(conversationId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That conversation is invalid." },
      { status: 400 },
    );
  }

  const { data: conversation, error: conversationError } = await auth.context.supabase
    .from("conversations")
    .select("id,type")
    .eq("id", conversationId)
    .maybeSingle();
  if (conversationError) return databaseErrorResponse();
  if (!conversation || conversation.type !== "group") {
    return NextResponse.json(
      { error: "GROUP_NOT_FOUND", message: "That group is unavailable." },
      { status: 404 },
    );
  }
  const { data: membership, error: membershipError } = await auth.context.supabase
    .from("conversation_members")
    .select("user_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", auth.context.user.id)
    .is("left_at", null)
    .maybeSingle();
  if (membershipError) return databaseErrorResponse();
  if (!membership) {
    return NextResponse.json(
      { error: "GROUP_NOT_FOUND", message: "That group is unavailable." },
      { status: 404 },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("list_group_members", {
    target_conversation_id: conversationId,
  });
  if (error) return databaseErrorResponse("We could not load group members.");
  const members = data.map((member) => ({ ...member, avatar_url: null }));
  return NextResponse.json({ members });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId } = await params;
  const body = await readJsonBody(request);
  const submittedIds = Array.isArray(body?.memberIds) ? body.memberIds : [];
  const memberIds = submittedIds.filter(isUuid).map((memberId) => memberId.toLowerCase());
  if (
    !isUuid(conversationId) ||
    memberIds.length < 1 ||
    memberIds.length > 49 ||
    memberIds.length !== submittedIds.length ||
    new Set(memberIds).size !== memberIds.length ||
    memberIds.includes(auth.context.user.id.toLowerCase())
  ) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose 1 to 49 different accepted contacts." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("add_group_members", {
    target_conversation_id: conversationId,
    requested_member_ids: memberIds,
  });
  if (error) {
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "GROUP_SETTINGS_UNAVAILABLE", message: "Only group owners and admins can add accepted contacts." },
        { status: 403 },
      );
    }
    if (error.code === "22023") {
      return NextResponse.json(
        { error: "INVALID_INPUT", message: error.message.includes("50 members") ? error.message : "Those contacts cannot be added to this group." },
        { status: 400 },
      );
    }
    return databaseErrorResponse("We could not add those contacts.");
  }
  return NextResponse.json({ addedCount: data }, { status: 201 });
}
