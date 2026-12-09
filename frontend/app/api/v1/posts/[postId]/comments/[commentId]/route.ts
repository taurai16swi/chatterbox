import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid } from "@/lib/supabase/request";

export async function DELETE(_request: Request, { params }: { params: Promise<{ postId: string; commentId: string }> }) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { postId, commentId } = await params;
  if (!isUuid(postId) || !isUuid(commentId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That comment is invalid." }, { status: 400 });
  const { data, error } = await auth.context.supabase.from("post_comments").delete()
    .eq("id", commentId).eq("post_id", postId).eq("user_id", auth.context.user.id).select("id").maybeSingle();
  if (error) return databaseErrorResponse("We could not delete that comment.");
  if (!data) return NextResponse.json({ error: "COMMENT_NOT_FOUND", message: "That comment is unavailable." }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
