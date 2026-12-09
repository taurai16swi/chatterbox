import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";
import { addProfilePhotoUrls } from "@/lib/supabase/profile-photos";

const storyPathPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/media$/i;
const allowedMediaTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "video/mp4",
  "video/webm",
]);
const maxMediaSize = 10 * 1024 * 1024;

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { data, error } = await auth.context.supabase
    .from("user_stories")
    .select("id,user_id,caption,media_path,media_mime_type,media_size,created_at,expires_at,audience_mode")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return databaseErrorResponse("We could not load stories.");

  const authorIds = Array.from(new Set(data.map((story) => story.user_id)));
  const { data: authors, error: authorError } = authorIds.length
    ? await auth.context.supabase.rpc("list_visible_story_authors", { requested_user_ids: authorIds })
    : { data: [], error: null };
  if (authorError) return databaseErrorResponse("We could not load status profiles.");
  const authorsWithPhotos = await addProfilePhotoUrls(auth.context.supabase, authors ?? []);
  const authorsById = new Map(authorsWithPhotos.map((author) => [author.user_id, author]));

  const storyIds = data.map((story) => story.id);
  const [viewResult, reactionResult] = storyIds.length
    ? await Promise.all([
        auth.context.supabase
          .from("story_views")
          .select("story_id,viewer_id,viewed_at")
          .in("story_id", storyIds),
        auth.context.supabase
          .from("story_reactions")
          .select("story_id,reactor_id,reaction,created_at")
          .in("story_id", storyIds),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
      ];
  if (viewResult.error || reactionResult.error) {
    return databaseErrorResponse("We could not load story activity.");
  }

  const viewsByStory = new Map<string, typeof viewResult.data>();
  for (const view of viewResult.data ?? []) {
    viewsByStory.set(view.story_id, [...(viewsByStory.get(view.story_id) ?? []), view]);
  }
  const reactionsByStory = new Map<string, typeof reactionResult.data>();
  for (const reaction of reactionResult.data ?? []) {
    reactionsByStory.set(reaction.story_id, [...(reactionsByStory.get(reaction.story_id) ?? []), reaction]);
  }

  const stories = await Promise.all(data.map(async (story) => {
    const views = viewsByStory.get(story.id) ?? [];
    const reactions = reactionsByStory.get(story.id) ?? [];
    const activity = {
      viewer_count: story.user_id === auth.context.user.id ? views.length : null,
      viewed_by_me: views.some((view) => view.viewer_id === auth.context.user.id),
      viewers: story.user_id === auth.context.user.id
        ? views.map(({ viewer_id, viewed_at }) => ({ viewer_id, viewed_at }))
        : [],
      my_reaction: reactions.find((reaction) => reaction.reactor_id === auth.context.user.id)?.reaction ?? null,
      reactions: story.user_id === auth.context.user.id
        ? reactions.map(({ reactor_id, reaction, created_at }) => ({ reactor_id, reaction, created_at }))
        : [],
    };
    const author = authorsById.get(story.user_id);
    const authorDetails = {
      author_display_name: author?.display_name ?? "Chatterbox member",
      author_chatter_tag: author?.chatter_tag ?? null,
      author_avatar_url: author?.avatar_url ?? null,
    };
    if (!story.media_path) return { ...story, ...authorDetails, ...activity, media_url: null };
    const secondsUntilExpiration = Math.floor(
      (Date.parse(story.expires_at) - Date.now()) / 1000,
    );
    if (secondsUntilExpiration <= 0) return { ...story, ...authorDetails, ...activity, media_url: null };
    const { data: signed, error: signingError } = await auth.context.supabase.storage
      .from("user-stories")
      .createSignedUrl(story.media_path, Math.min(5 * 60, secondsUntilExpiration));
    return { ...story, ...authorDetails, ...activity, media_url: signingError ? null : signed.signedUrl };
  }));

  return NextResponse.json({ stories });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  const id = typeof body?.id === "string" ? body.id : "";
  const caption = typeof body?.caption === "string" ? body.caption.trim() : "";
  const mediaPath = typeof body?.mediaPath === "string" ? body.mediaPath : null;
  const mediaMimeType = typeof body?.mediaMimeType === "string" ? body.mediaMimeType : null;
  const mediaSize = typeof body?.mediaSize === "number" ? body.mediaSize : null;
  const audienceMode = body?.audienceMode === "everyone" || body?.audienceMode === "selected" ? body.audienceMode : "default";
  const recipientIds = Array.isArray(body?.recipientIds) ? body.recipientIds.filter((item): item is string => typeof item === "string") : [];
  const hasMedia = mediaPath !== null;

  if (
    !isUuid(id) ||
    caption.length > 280 ||
    recipientIds.length > 200 || recipientIds.some((recipientId) => !isUuid(recipientId)) ||
    new Set(recipientIds).size !== recipientIds.length ||
    (audienceMode === "selected" && recipientIds.length === 0) ||
    (audienceMode !== "selected" && recipientIds.length > 0) ||
    (!hasMedia && (!caption || mediaMimeType !== null || mediaSize !== null)) ||
    (hasMedia && (
      mediaPath !== `${auth.context.user.id}/${id}/media` ||
      !storyPathPattern.test(mediaPath) ||
      !allowedMediaTypes.has(mediaMimeType ?? "") ||
      !Number.isInteger(mediaSize) || mediaSize === null || mediaSize < 1 || mediaSize > maxMediaSize
    ))
  ) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Add text or choose a supported photo or video up to 10 MB." },
      { status: 400 },
    );
  }

  if (hasMedia && mediaPath) {
    const { data: objects, error: storageError } = await auth.context.supabase.storage
      .from("user-stories")
      .list(`${auth.context.user.id}/${id}`, { limit: 5, search: "media" });
    const uploaded = objects?.find((object) => object.name === "media");
    const actualSize = uploaded?.metadata?.size;
    const actualType = uploaded?.metadata?.mimetype;
    if (
      storageError || !uploaded || actualSize !== mediaSize || actualType !== mediaMimeType
    ) {
      return NextResponse.json(
        { error: "STORY_MEDIA_NOT_FOUND", message: "Upload the selected media and try again." },
        { status: 400 },
      );
    }
  }

  const { data, error } = await auth.context.supabase
    .from("user_stories")
    .insert({
      id,
      user_id: auth.context.user.id,
      caption,
      media_path: mediaPath,
      media_mime_type: mediaMimeType,
      media_size: mediaSize,
      audience_mode: audienceMode,
    })
    .select("id,user_id,caption,media_path,media_mime_type,media_size,created_at,expires_at,audience_mode")
    .single();

  if (error || !data) return databaseErrorResponse("We could not post that story.");
  if (recipientIds.length) {
    const { error: audienceError } = await auth.context.supabase.from("user_story_audience")
      .insert(recipientIds.map((user_id) => ({ story_id: id, user_id })));
    if (audienceError) {
      await auth.context.supabase.from("user_stories").delete().eq("id", id);
      return NextResponse.json({ error: "INVALID_AUDIENCE", message: "Choose people who currently follow you." }, { status: 400 });
    }
  }
  return NextResponse.json({ story: data }, { status: 201 });
}
