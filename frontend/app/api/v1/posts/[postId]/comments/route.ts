import { NextResponse } from "next/server";
import { addProfilePhotoUrls } from "@/lib/supabase/profile-photos";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ postId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { postId } = await params;
  if (!isUuid(postId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That post is invalid." }, { status: 400 });

  const { data: comments, error } = await auth.context.supabase.from("post_comments")
    .select("id,post_id,user_id,body,created_at").eq("post_id", postId)
    .order("created_at", { ascending: true }).limit(100);
  if (error) return databaseErrorResponse("We could not load comments.");
  if (!comments?.length) return NextResponse.json({ comments: [] });

  const { data: authors, error: authorError } = await auth.context.supabase.rpc("list_visible_post_comment_authors", { target_post_id: postId });
  if (authorError) return databaseErrorResponse("We could not load comment authors.");
  const authorsWithPhotos = await addProfilePhotoUrls(auth.context.supabase, authors ?? []);
  const authorById = new Map(authorsWithPhotos.map((author) => [author.user_id, author]));
  return NextResponse.json({ comments: comments.map((comment) => ({ ...comment, author: authorById.get(comment.user_id) ?? null })) });
}

export async function POST(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { postId } = await params;
  const body = await readJsonBody(request);
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  if (!isUuid(postId) || text.length < 1 || text.length > 2000) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Write a comment of up to 2,000 characters." }, { status: 400 });
  }
  const { data, error } = await auth.context.supabase.from("post_comments")
    .insert({ post_id: postId, user_id: auth.context.user.id, body: text })
    .select("id,post_id,user_id,body,created_at").single();
  if (error?.code === "42501") return NextResponse.json({ error: "POST_UNAVAILABLE", message: "That post is unavailable." }, { status: 404 });
  if (error) return databaseErrorResponse("We could not add your comment.");
  return NextResponse.json({ comment: data }, { status: 201 });
}
