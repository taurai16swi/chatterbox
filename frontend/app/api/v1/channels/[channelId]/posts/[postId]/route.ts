import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ channelId: string; postId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { channelId, postId } = await params;
  const body = await readJsonBody(request);
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  if (!isUuid(channelId) || !isUuid(postId) || text.length > 10000) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Write a channel update of up to 10,000 characters." }, { status: 400 });
  }
  const { data, error } = await auth.context.supabase.from("channel_posts").update({ body: text, updated_at: new Date().toISOString() })
    .eq("id", postId).eq("channel_id", channelId).eq("author_id", auth.context.user.id)
    .select("id,channel_id,author_id,body,created_at,updated_at").maybeSingle();
  if (error) return databaseErrorResponse("We could not edit this channel update.");
  if (!data) return NextResponse.json({ error: "POST_NOT_FOUND", message: "That channel update is unavailable." }, { status: 404 });
  return NextResponse.json({ post: data });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { channelId, postId } = await params;
  if (!isUuid(channelId) || !isUuid(postId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That channel update is invalid." }, { status: 400 });
  const { data, error } = await auth.context.supabase.from("channel_posts").delete()
    .eq("id", postId).eq("channel_id", channelId).eq("author_id", auth.context.user.id).select("id,image_paths").maybeSingle();
  if (error) return databaseErrorResponse("We could not remove this channel update.");
  if (!data) return NextResponse.json({ error: "POST_NOT_FOUND", message: "That channel update is unavailable." }, { status: 404 });
  if (data.image_paths.length) await auth.context.supabase.storage.from("channel-media").remove(data.image_paths);
  return NextResponse.json({ deleted: true });
}
