import { NextResponse } from "next/server";
import { getAuthenticatedContext, isUuid } from "@/lib/supabase/request";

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
  const { data, error } = await auth.context.supabase.rpc("list_conversation_presence", {
    target_conversation_id: conversationId,
  });
  if (error) {
    return NextResponse.json(
      { error: "PRESENCE_UNAVAILABLE", message: "We could not load active status." },
      { status: 503 },
    );
  }
  return NextResponse.json({ presence: data });
}
