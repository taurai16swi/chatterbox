import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid } from "@/lib/supabase/request";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { conversationId } = await params;
  if (!isUuid(conversationId)) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "That conversation is invalid." }, { status: 400 });
  }
  const { data, error } = await auth.context.supabase.rpc("exit_incognito_conversation", {
    target_conversation_id: conversationId,
  });
  if (error) {
    if (error.code === "42501") return NextResponse.json({ error: "CONVERSATION_NOT_FOUND", message: "Incognito mode is not active." }, { status: 404 });
    return databaseErrorResponse("Incognito messages could not be erased.");
  }
  return NextResponse.json({ erased: data });
}
