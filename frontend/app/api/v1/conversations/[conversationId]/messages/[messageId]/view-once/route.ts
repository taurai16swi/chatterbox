import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedContext, isUuid } from "@/lib/supabase/request";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string; messageId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId, messageId } = await params;
  if (!isUuid(conversationId) || !isUuid(messageId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That view-once message is invalid." },
      { status: 400 },
    );
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json(
      { error: "SERVICE_UNAVAILABLE", message: "View-once media is not configured on this server." },
      { status: 503 },
    );
  }

  const { data: message, error } = await auth.context.supabase
    .from("messages")
    .select("id,conversation_id,sender_id,message_kind")
    .eq("id", messageId)
    .eq("conversation_id", conversationId)
    .maybeSingle();
  if (error || !message || message.message_kind !== "view_once") {
    return NextResponse.json(
      { error: "MESSAGE_UNAVAILABLE", message: "That view-once message is unavailable." },
      { status: 404 },
    );
  }
  if (message.sender_id === auth.context.user.id) {
    return NextResponse.json(
      { error: "VIEW_ONCE_UNAVAILABLE", message: "Senders cannot reopen their own view-once content." },
      { status: 403 },
    );
  }

  const { data: privatePayload, error: payloadError } = await admin
    .from("view_once_message_payloads")
    .select("attachment_path")
    .eq("message_id", messageId)
    .maybeSingle();
  if (payloadError) {
    return NextResponse.json(
      { error: "VIEW_ONCE_UNAVAILABLE", message: "The one-time content could not be prepared." },
      { status: 503 },
    );
  }
  let attachmentUrl: string | null = null;
  if (privatePayload?.attachment_path) {
    const { data: signed, error: signError } = await admin.storage
      .from("view-once-uploads")
      .createSignedUrl(privatePayload.attachment_path, 60);
    if (signError || !signed) {
      return NextResponse.json(
        { error: "VIEW_ONCE_MEDIA_UNAVAILABLE", message: "The one-time media could not be prepared." },
        { status: 503 },
      );
    }
    attachmentUrl = signed.signedUrl;
  }

  const { data, error: openError } = await auth.context.supabase.rpc("open_view_once_message", {
    target_message_id: messageId,
  });
  if (openError) {
    return NextResponse.json(
      { error: "VIEW_ONCE_UNAVAILABLE", message: "That content has expired or cannot be opened." },
      { status: 410 },
    );
  }
  const payload = data?.[0];
  if (!payload) {
    return NextResponse.json(
      { error: "VIEW_ONCE_ALREADY_OPENED", message: "This content has already been opened or expired." },
      { status: 410 },
    );
  }

  return NextResponse.json({
    content: {
      body: payload.message_body,
      attachmentName: payload.attachment_name,
      attachmentMimeType: payload.attachment_mime_type,
      attachmentUrl,
    },
  });
}
