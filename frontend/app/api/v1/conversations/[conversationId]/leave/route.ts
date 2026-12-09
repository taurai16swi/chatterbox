import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
} from "@/lib/supabase/request";

export async function POST(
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

  const { data, error } = await auth.context.supabase.rpc("leave_group", {
    target_conversation_id: conversationId,
  });
  if (error) {
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "GROUP_UNAVAILABLE", message: "You are not an active member of this group." },
        { status: 403 },
      );
    }
    if (error.code === "22023") {
      return NextResponse.json(
        { error: "GROUP_UNAVAILABLE", message: "Add another member before leaving this group." },
        { status: 400 },
      );
    }
    return databaseErrorResponse("We could not leave this group.");
  }
  return NextResponse.json({ nextOwnerId: data });
}
