import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid } from "@/lib/supabase/request";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string; messageId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { conversationId, messageId } = await params;
  if (!isUuid(conversationId) || !isUuid(messageId)) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "That file is unavailable." }, { status: 400 });
  }

  const { data: message, error: messageError } = await auth.context.supabase
    .from("messages")
    .select("attachment_path,attachment_name,attachment_mime_type,deleted_at,expires_at")
    .eq("conversation_id", conversationId)
    .eq("id", messageId)
    .maybeSingle();
  if (messageError) return databaseErrorResponse("We could not prepare that download.");
  if (!message?.attachment_path || message.deleted_at || (message.expires_at && Date.parse(message.expires_at) <= Date.now())) {
    return NextResponse.json({ error: "FILE_UNAVAILABLE", message: "That shared file is no longer available." }, { status: 404 });
  }

  const { data: file, error: fileError } = await auth.context.supabase.storage
    .from("chat-uploads")
    .download(message.attachment_path);
  if (fileError || !file) return NextResponse.json({ error: "FILE_UNAVAILABLE", message: "That shared file is no longer available." }, { status: 404 });

  const fileName = (message.attachment_name ?? "shared-file").replace(/[\r\n]/g, "_");
  const asciiName = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") || "shared-file";
  const encodedName = encodeURIComponent(fileName).replace(/['()]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(file, {
    headers: {
      "Content-Type": message.attachment_mime_type ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
      "Content-Length": String(file.size),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
