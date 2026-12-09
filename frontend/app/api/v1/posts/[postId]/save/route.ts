import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

export async function POST(request: Request, { params }: { params: Promise<{ postId: string }> }) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { postId } = await params;
  const body = await readJsonBody(request);
  if (!isUuid(postId) || typeof body?.saved !== "boolean") return NextResponse.json({ error: "INVALID_INPUT", message: "Choose whether to save this post." }, { status: 400 });
  const result = body.saved
    ? await auth.context.supabase.from("saved_posts").upsert({ post_id: postId, user_id: auth.context.user.id }, { onConflict: "post_id,user_id", ignoreDuplicates: true })
    : await auth.context.supabase.from("saved_posts").delete().eq("post_id", postId).eq("user_id", auth.context.user.id);
  if (result.error) return databaseErrorResponse("We could not update your saved posts.");
  return NextResponse.json({ saved: body.saved });
}
