import { NextResponse } from "next/server";
import { getAuthenticatedContext, isUuid } from "@/lib/supabase/request";
import { kyleDatabaseError } from "@/lib/kyle/http";

type RouteContext = { params: Promise<{ conversationId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { context, response } = await getAuthenticatedContext();
  if (response) return response;
  const { conversationId } = await params;
  if (!isUuid(conversationId)) return NextResponse.json({ message: "That Kyle conversation could not be found." }, { status: 404 });

  const { data: conversation, error: conversationError } = await context.supabase
    .from("kyle_conversations")
    .select("id,title,created_at,updated_at")
    .eq("id", conversationId)
    .eq("user_id", context.user.id)
    .maybeSingle();
  if (conversationError) return kyleDatabaseError(conversationError);
  if (!conversation) return NextResponse.json({ message: "That Kyle conversation could not be found." }, { status: 404 });

  const { data: messages, error: messageError } = await context.supabase
    .from("kyle_messages")
    .select("id,role,content,created_at,reply_to_message_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", context.user.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(300);
  if (messageError) return kyleDatabaseError(messageError);
  return NextResponse.json({ conversation, messages: messages ? [...messages].reverse() : [] });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { context, response } = await getAuthenticatedContext();
  if (response) return response;
  const { conversationId } = await params;
  if (!isUuid(conversationId)) return NextResponse.json({ message: "That Kyle conversation could not be found." }, { status: 404 });

  const { data, error } = await context.supabase
    .from("kyle_conversations")
    .delete()
    .eq("id", conversationId)
    .eq("user_id", context.user.id)
    .select("id")
    .maybeSingle();
  if (error) return kyleDatabaseError(error);
  if (!data) return NextResponse.json({ message: "That Kyle conversation could not be found." }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
