import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid } from "@/lib/supabase/request";

export async function GET(_request: Request, { params }: { params: Promise<{ postId: string }> }) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { postId } = await params;
  if (!isUuid(postId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That post is invalid." }, { status: 400 });
  const { data: post, error } = await auth.context.supabase.from("posts").select("media_path,media_mime_type,post_type")
    .eq("id", postId).maybeSingle();
  if (error) return databaseErrorResponse("We could not load that post.");
  if (!post || !post.media_path || !post.media_mime_type) return NextResponse.json({ error: "POST_NOT_FOUND", message: "That post does not have downloadable media." }, { status: 404 });
  const extension = post.media_mime_type.split("/")[1] ?? "bin";
  const { data, error: signingError } = await auth.context.supabase.storage.from("user-posts")
    .createSignedUrl(post.media_path, 5 * 60, { download: `chatterbox-${post.post_type}-${postId}.${extension}` });
  if (signingError || !data) return databaseErrorResponse("We could not prepare this download.");
  return NextResponse.json({ url: data.signedUrl });
}
