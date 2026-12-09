import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ conversationId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { conversationId } = await params;
  if (!isUuid(conversationId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That conversation is invalid." }, { status: 400 });
  const { data, error } = await auth.context.supabase.from("conversation_typing")
    .select("user_id,typing_until").eq("conversation_id", conversationId)
    .neq("user_id", auth.context.user.id).gt("typing_until", new Date().toISOString());
  if (error) return databaseErrorResponse("We could not load typing status.");
  return NextResponse.json({ typing: data ?? [] });
}

export async function POST(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { conversationId } = await params;
  const body = await readJsonBody(request);
  if (!isUuid(conversationId) || typeof body?.typing !== "boolean") return NextResponse.json({ error: "INVALID_INPUT", message: "That typing update is invalid." }, { status: 400 });
  if (!body.typing) {
    const { error } = await auth.context.supabase.from("conversation_typing").delete()
      .eq("conversation_id", conversationId).eq("user_id", auth.context.user.id);
    if (error) return databaseErrorResponse("We could not update typing status.");
  } else {
    const { error } = await auth.context.supabase.from("conversation_typing").upsert({
      conversation_id: conversationId, user_id: auth.context.user.id,
      typing_until: new Date(Date.now() + 8000).toISOString(),
    }, { onConflict: "conversation_id,user_id" });
    if (error) return databaseErrorResponse("We could not update typing status.");
  }
  return NextResponse.json({ saved: true });
}
