import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ postId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { postId } = await params;
  const body = await readJsonBody(request);
  if (!isUuid(postId) || !body) return NextResponse.json({ error: "INVALID_INPUT", message: "That post update is invalid." }, { status: 400 });
  const { data: current, error: readError } = await auth.context.supabase.from("posts").select("post_type,media_path")
    .eq("id", postId).eq("user_id", auth.context.user.id).maybeSingle();
  if (readError) return databaseErrorResponse("We could not load this post.");
  if (!current) return NextResponse.json({ error: "POST_NOT_FOUND", message: "That post is unavailable." }, { status: 404 });
  const update: {
    hide_like_count?: boolean;
    archived_at?: string | null;
    caption?: string;
    article_title?: string;
    article_body?: string;
    article_links?: string[];
    media_path?: string;
    media_mime_type?: string;
    media_size?: number;
  } = {};
  if ("hideLikeCount" in body) {
    if (typeof body.hideLikeCount !== "boolean") return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a valid likes setting." }, { status: 400 });
    update.hide_like_count = body.hideLikeCount;
  }
  if ("archived" in body) {
    if (typeof body.archived !== "boolean") return NextResponse.json({ error: "INVALID_INPUT", message: "Choose whether to archive this post." }, { status: 400 });
    update.archived_at = body.archived ? new Date().toISOString() : null;
  }
  if ("caption" in body) {
    if (typeof body.caption !== "string" || body.caption.trim().length > 2200) return NextResponse.json({ error: "INVALID_INPUT", message: "Captions can be up to 2,200 characters." }, { status: 400 });
    update.caption = body.caption.trim();
  }
  const articleFields = "articleTitle" in body || "articleBody" in body || "articleLinks" in body;
  if (articleFields) {
    if (current.post_type !== "article") return NextResponse.json({ error: "INVALID_INPUT", message: "Only articles have article fields." }, { status: 400 });
    const title = typeof body.articleTitle === "string" ? body.articleTitle.trim() : "";
    const articleBody = typeof body.articleBody === "string" ? body.articleBody.trim() : "";
    const links = Array.isArray(body.articleLinks) ? body.articleLinks : [];
    const normalizedLinks = links.map((link) => typeof link === "string" ? link.trim() : "");
    const validLinks = normalizedLinks.length <= 5 && normalizedLinks.every((link) => {
      try {
        const url = new URL(link);
        return link.length <= 2048 && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
      } catch { return false; }
    });
    if (title.length < 1 || title.length > 180 || articleBody.length < 1 || articleBody.length > 20000 || !validLinks) {
      return NextResponse.json({ error: "INVALID_INPUT", message: "Add an article title, body, and up to five valid links." }, { status: 400 });
    }
    update.article_title = title;
    update.article_body = articleBody;
    update.article_links = normalizedLinks;
  }
  const mediaFields = "mediaPath" in body || "mediaMimeType" in body || "mediaSize" in body;
  if (mediaFields) {
    const mediaPath = typeof body.mediaPath === "string" ? body.mediaPath : "";
    const mediaMimeType = typeof body.mediaMimeType === "string" ? body.mediaMimeType : "";
    const mediaSize = typeof body.mediaSize === "number" ? body.mediaSize : 0;
    const expectedPrefix = `${auth.context.user.id}/${postId}/media-`;
    const validPath = mediaPath.startsWith(expectedPrefix) && /^[0-9a-f-]{36}$/i.test(mediaPath.slice(expectedPrefix.length));
    const allowedTypes = current.post_type === "article"
      ? new Set(["image/jpeg", "image/png", "image/webp", "image/avif"])
      : current.post_type === "reel"
        ? new Set(["video/mp4", "video/webm"])
        : new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "video/mp4", "video/webm"]);
    if (!validPath || !allowedTypes.has(mediaMimeType) || !Number.isInteger(mediaSize) || mediaSize < 1 || mediaSize > 50 * 1024 * 1024) {
      return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a valid replacement image or video up to 50 MB." }, { status: 400 });
    }
    update.media_path = mediaPath;
    update.media_mime_type = mediaMimeType;
    update.media_size = mediaSize;
  }
  if (Object.keys(update).length === 0) return NextResponse.json({ error: "INVALID_INPUT", message: "Choose something to update." }, { status: 400 });
  const { data, error } = await auth.context.supabase.from("posts").update(update)
    .eq("id", postId).eq("user_id", auth.context.user.id).select("id").maybeSingle();
  if (error) return databaseErrorResponse("We could not update this post.");
  if (!data) return NextResponse.json({ error: "POST_NOT_FOUND", message: "That post is unavailable." }, { status: 404 });
  if (mediaFields && current.media_path && current.media_path !== update.media_path) {
    await auth.context.supabase.storage.from("user-posts").remove([current.media_path]);
  }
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
