import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId } = await params;
  const body = await readJsonBody(request);
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!isUuid(conversationId) || title.length < 1 || title.length > 80) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Group names must be 1 to 80 characters." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("update_group_title", {
    target_conversation_id: conversationId,
    requested_title: title,
  });
  if (error) {
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "GROUP_SETTINGS_UNAVAILABLE", message: "Only group owners and admins can edit this group." },
        { status: 403 },
      );
    }
    if (error.code === "22023") {
      return NextResponse.json(
        { error: "INVALID_INPUT", message: "Group names must be 1 to 80 characters." },
        { status: 400 },
      );
    }
    return databaseErrorResponse("We could not update the group name.");
  }
  return NextResponse.json({ title: data });
}
