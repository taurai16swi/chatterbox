import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ postId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { postId } = await params;
  const body = await readJsonBody(request);
  if (!isUuid(postId) || typeof body?.hideLikeCount !== "boolean") return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a valid likes setting." }, { status: 400 });
  const { data, error } = await auth.context.supabase.from("posts").update({ hide_like_count: body.hideLikeCount })
    .eq("id", postId).eq("user_id", auth.context.user.id).select("id").maybeSingle();
  if (error) return databaseErrorResponse("We could not update this post.");
  if (!data) return NextResponse.json({ error: "POST_NOT_FOUND", message: "That post is unavailable." }, { status: 404 });
  return NextResponse.json({ saved: true });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { postId } = await params;
  if (!isUuid(postId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That post is invalid." }, { status: 400 });
  const { data: post, error: readError } = await auth.context.supabase.from("posts").select("media_path")
    .eq("id", postId).eq("user_id", auth.context.user.id).maybeSingle();
  if (readError) return databaseErrorResponse("We could not load that post.");
  if (!post) return NextResponse.json({ error: "POST_NOT_FOUND", message: "That post is unavailable." }, { status: 404 });
  const { error } = await auth.context.supabase.from("posts").delete().eq("id", postId).eq("user_id", auth.context.user.id);
  if (error) return databaseErrorResponse("We could not delete that post.");
  if (post.media_path) await auth.context.supabase.storage.from("user-posts").remove([post.media_path]);
  return NextResponse.json({ deleted: true });
}
