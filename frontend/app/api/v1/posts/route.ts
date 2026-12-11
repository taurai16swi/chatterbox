import { NextResponse } from "next/server";
import { addProfilePhotoUrls } from "@/lib/supabase/profile-photos";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";
import { createSupabaseUserClient } from "@/lib/supabase/server";

const mediaPathPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/media$/i;
const mediaTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "video/mp4", "video/webm"]);

export async function GET(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const url = new URL(request.url);
  const profileId = url.searchParams.get("profileId");
  const postId = url.searchParams.get("post");
  const savedOnly = url.searchParams.get("saved") === "true";
  const archivedOnly = url.searchParams.get("archived") === "true";
  if (profileId && !isUuid(profileId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That profile is invalid." }, { status: 400 });
  if (postId && !isUuid(postId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That post is invalid." }, { status: 400 });
  if (archivedOnly && profileId !== auth.context.user.id) return NextResponse.json({ error: "FORBIDDEN", message: "Archived posts are private to their owner." }, { status: 403 });

  let savedIds: string[] | null = null;
  if (savedOnly) {
    const { data, error } = await auth.context.supabase.from("saved_posts").select("post_id")
      .eq("user_id", auth.context.user.id).order("created_at", { ascending: false }).limit(100);
    if (error) return databaseErrorResponse("We could not load saved posts.");
    savedIds = (data ?? []).map((item) => item.post_id);
    if (!savedIds.length) return NextResponse.json({ posts: [] });
  }

  let query = auth.context.supabase.from("posts")
    .select("id,user_id,post_type,caption,media_path,media_mime_type,media_size,article_title,article_body,article_links,audience,hide_like_count,archived_at,created_at")
    .order("created_at", { ascending: false }).limit(100);
  query = archivedOnly ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (profileId) query = query.eq("user_id", profileId);
  if (postId) query = query.eq("id", postId);
  if (savedIds) query = query.in("id", savedIds);
  const { data, error } = await query;
  if (error) return databaseErrorResponse("We could not load posts.");
  const posts = data ?? [];
  if (!posts.length) return NextResponse.json({ posts: [] });

  const postIds = posts.map((post) => post.id);
  const authorIds = Array.from(new Set(posts.map((post) => post.user_id)));
  const [authorResult, likeResult, savedResult, commentResult, viewResult] = await Promise.all([
    auth.context.supabase.rpc("list_visible_post_authors", { requested_post_ids: postIds }),
    auth.context.supabase.from("post_likes").select("post_id,user_id").in("post_id", postIds),
    auth.context.supabase.from("saved_posts").select("post_id").eq("user_id", auth.context.user.id).in("post_id", postIds),
    auth.context.supabase.rpc("list_visible_post_comment_counts", { requested_post_ids: postIds }),
    auth.context.supabase.rpc("list_visible_reel_view_counts", { requested_post_ids: postIds }),
  ]);
  if (authorResult.error || likeResult.error || savedResult.error || commentResult.error) return databaseErrorResponse("We could not load post activity.");
  if (viewResult.error) console.warn("Reel view counts are unavailable until the reel views migration is applied.");
  const authorRows = (authorResult.data ?? []).filter((author) => authorIds.includes(author.user_id));
  const authorsWithPhotos = await addProfilePhotoUrls(auth.context.supabase, authorRows);
  const authorById = new Map(authorsWithPhotos.map((author) => [author.user_id, author]));
  const likesByPost = new Map<string, typeof likeResult.data>();
  for (const like of likeResult.data ?? []) likesByPost.set(like.post_id, [...(likesByPost.get(like.post_id) ?? []), like]);
  const savedSet = new Set((savedResult.data ?? []).map((item) => item.post_id));
  const commentsByPost = new Map((commentResult.data ?? []).map((item) => [item.post_id, Number(item.comment_count)]));
  const viewsByPost = new Map((viewResult.data ?? []).map((item) => [item.post_id, Number(item.view_count)]));
  const enriched = await Promise.all(posts.map(async (post) => {
    const { data: signed } = post.media_path
      ? await auth.context!.supabase.storage.from("user-posts").createSignedUrl(post.media_path, 60 * 60)
      : { data: null };
    const likes = likesByPost.get(post.id) ?? [];
    return {
      ...post,
      author: authorById.get(post.user_id) ?? null,
      media_url: signed?.signedUrl ?? null,
      comment_count: commentsByPost.get(post.id) ?? 0,
      view_count: viewsByPost.get(post.id) ?? 0,
      like_count: post.hide_like_count && post.user_id !== auth.context!.user.id ? null : likes.length,
      liked_by_me: likes.some((like) => like.user_id === auth.context!.user.id),
      saved_by_me: savedSet.has(post.id),
    };
  }));
  return NextResponse.json({ posts: enriched });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { data: sessionData, error: sessionError } = await auth.context.supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (sessionError || !accessToken || sessionData.session?.user.id !== auth.context.user.id) {
    return NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Please sign in to continue." },
      { status: 401 },
    );
  }
  const { data: tokenUser, error: tokenError } = await auth.context.supabase.auth.getUser(accessToken);
  if (tokenError || tokenUser.user?.id !== auth.context.user.id) {
    return NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Please sign in to continue." },
      { status: 401 },
    );
  }
  const supabase = createSupabaseUserClient(accessToken);
  const body = await readJsonBody(request);
  const id = typeof body?.id === "string" ? body.id : "";
  const postType = body?.postType;
  const caption = typeof body?.caption === "string" ? body.caption.trim() : "";
  const articleTitle = typeof body?.articleTitle === "string" ? body.articleTitle.trim() : "";
  const articleBody = typeof body?.articleBody === "string" ? body.articleBody.trim() : "";
  const rawArticleLinks = Array.isArray(body?.articleLinks) ? body.articleLinks : [];
  const articleLinks = rawArticleLinks.map((value) => typeof value === "string" ? value.trim() : "");
  const mediaPath = typeof body?.mediaPath === "string" ? body.mediaPath : "";
  const mediaMimeType = typeof body?.mediaMimeType === "string" ? body.mediaMimeType : "";
  const mediaSize = typeof body?.mediaSize === "number" ? body.mediaSize : 0;
  const audience = body?.audience;
  const hideLikeCount = body?.hideLikeCount === true;
  const recipientIds = Array.isArray(body?.recipientIds) ? body.recipientIds.filter((item): item is string => typeof item === "string") : [];
  const isArticle = postType === "article";
  const isValidArticleLinks = articleLinks.length <= 5 && articleLinks.every((link) => {
    if (!link || link.length > 2048) return false;
    try {
      const url = new URL(link);
      return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
    } catch {
      return false;
    }
  });
  const articleMediaIsValid = mediaPath === `${auth.context.user.id}/${id}/media`
    && mediaPathPattern.test(mediaPath)
    && mediaTypes.has(mediaMimeType)
    && mediaMimeType.startsWith("image/")
    && Number.isInteger(mediaSize) && mediaSize >= 1 && mediaSize <= 50 * 1024 * 1024;
  if (!isUuid(id) || (postType !== "post" && postType !== "reel" && !isArticle) || caption.length > 2200
    || audience !== "everyone" && audience !== "selected"
    || (isArticle
      ? !articleMediaIsValid || articleTitle.length < 1 || articleTitle.length > 180 || articleBody.length < 1 || articleBody.length > 20_000
        || articleLinks.some((link) => !link) || !isValidArticleLinks
      : mediaPath !== `${auth.context.user.id}/${id}/media` || !mediaPathPattern.test(mediaPath)
        || !mediaTypes.has(mediaMimeType) || !Number.isInteger(mediaSize) || mediaSize < 1 || mediaSize > 50 * 1024 * 1024
        || Boolean(articleTitle || articleBody || articleLinks.length))
    || (postType === "reel" && !mediaMimeType.startsWith("video/"))
    || recipientIds.length > 200 || recipientIds.some((recipientId) => !isUuid(recipientId))
    || new Set(recipientIds).size !== recipientIds.length
    || (audience === "selected" && recipientIds.length === 0)
    || (audience === "everyone" && recipientIds.length > 0)) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Add valid post content and choose an audience." }, { status: 400 });
  }
  const { data: objects, error: storageError } = await supabase.storage.from("user-posts")
    .list(`${auth.context.user.id}/${id}`, { limit: 5, search: "media" });
  const uploaded = objects?.find((object) => object.name === "media");
  if (storageError || !uploaded || uploaded.metadata?.size !== mediaSize || uploaded.metadata?.mimetype !== mediaMimeType) {
    return NextResponse.json({ error: "POST_MEDIA_NOT_FOUND", message: "The upload did not finish correctly. Please choose the file again and retry." }, { status: 400 });
  }

  const { error } = await supabase.from("posts").insert({
    id, user_id: auth.context.user.id, post_type: postType, caption,
    media_path: mediaPath, media_mime_type: mediaMimeType, media_size: mediaSize,
    article_title: isArticle ? articleTitle : null,
    article_body: isArticle ? articleBody : null,
    article_links: isArticle ? articleLinks : [],
    audience, hide_like_count: hideLikeCount,
  }, { defaultToNull: false });
  if (error) {
    console.error("[posts] insert failed", { code: error?.code, message: error?.message });
    return databaseErrorResponse("We could not publish this post. Please try again in a moment.");
  }
  if (recipientIds.length) {
    const { error: audienceError } = await supabase.from("post_audience")
      .insert(recipientIds.map((user_id) => ({ post_id: id, user_id })));
    if (audienceError) {
      await supabase.from("posts").delete().eq("id", id);
      return NextResponse.json({ error: "INVALID_AUDIENCE", message: "Choose people who currently follow you." }, { status: 400 });
    }
  }
  return NextResponse.json({ id }, { status: 201 });
}
