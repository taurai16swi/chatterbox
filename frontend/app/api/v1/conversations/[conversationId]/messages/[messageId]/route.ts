import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

const messageFields =
  "id,conversation_id,sender_id,client_message_id,body,created_at,edited_at,deleted_at,reply_to_message_id,attachment_path,attachment_name,attachment_mime_type,attachment_size";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ conversationId: string; messageId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId, messageId } = await params;
  if (!isUuid(conversationId) || !isUuid(messageId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That message is invalid." },
      { status: 400 },
    );
  }

  const body = await readJsonBody(request);
  if (!body || (body.action !== "edit" && body.action !== "delete")) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose edit or delete for this message." },
      { status: 400 },
    );
  }

  const updates = body.action === "edit"
    ? typeof body.body === "string" && body.body.trim().length > 0 && body.body.trim().length <= 4000
      ? { body: body.body.trim() }
      : null
    : { deleted_at: new Date().toISOString() };
  if (!updates) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Messages must contain 1–4000 characters." },
      { status: 400 },
    );
  }

  if (body.action === "edit") {
    const { data: target, error: targetError } = await auth.context.supabase
      .from("messages")
      .select("message_kind")
      .eq("conversation_id", conversationId)
      .eq("id", messageId)
      .eq("sender_id", auth.context.user.id)
      .maybeSingle();
    if (targetError) return databaseErrorResponse("We could not verify that message.");
    if (!target || target.message_kind !== "text") {
      return NextResponse.json(
        { error: "MESSAGE_CHANGE_DENIED", message: "Only text messages can be edited." },
        { status: 403 },
      );
    }
  }

  const { data, error } = await auth.context.supabase
    .from("messages")
    .update(updates)
    .eq("conversation_id", conversationId)
    .eq("id", messageId)
    .eq("sender_id", auth.context.user.id)
    .is("deleted_at", null)
    .select(messageFields)
    .maybeSingle();

  if (error?.code === "42501") {
    return NextResponse.json(
      { error: "MESSAGE_CHANGE_DENIED", message: "You can only edit or delete your own messages from the last 15 minutes." },
      { status: 403 },
    );
  }
  if (error) return databaseErrorResponse("We could not update this message.");
  if (!data) {
    return NextResponse.json(
      { error: "MESSAGE_CHANGE_DENIED", message: "You can only edit or delete your own messages from the last 15 minutes." },
      { status: 403 },
    );
  }

  if (body.action === "delete" && data.attachment_path) {
    try {
      await auth.context.supabase.storage
        .from("chat-uploads")
        .remove([data.attachment_path]);
    } catch {
      // The message is already deleted; stale storage cleanup is non-blocking.
    }
  }

  return NextResponse.json({ message: data });
}
