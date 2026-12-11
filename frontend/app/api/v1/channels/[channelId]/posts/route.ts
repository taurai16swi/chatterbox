import { NextResponse } from "next/server";
import { attachChannelPostsMedia, isChannelPostImagePath, MAX_CHANNEL_POST_IMAGES } from "@/lib/channels/media";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ channelId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { channelId } = await params;
  if (!isUuid(channelId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That channel is invalid." }, { status: 400 });
  const { data, error } = await auth.context.supabase.from("channel_posts")
    .select("id,channel_id,author_id,body,image_paths,created_at,updated_at")
    .eq("channel_id", channelId).order("created_at", { ascending: false }).limit(100);
  if (error) return databaseErrorResponse("We could not load channel posts.");
  return NextResponse.json({ posts: await attachChannelPostsMedia(auth.context.supabase, data ?? []) });
}

export async function POST(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { channelId } = await params;
  const body = await readJsonBody(request, 64_000);
  const postBody = typeof body?.body === "string" ? body.body.trim() : "";
  const postId = body?.id;
  const imagePaths = Array.isArray(body?.image_paths) ? body.image_paths : [];
  if (!isUuid(channelId) || !isUuid(postId) || postBody.length > 10000 || imagePaths.length > MAX_CHANNEL_POST_IMAGES
    || (postBody.length === 0 && imagePaths.length === 0)
    || imagePaths.some((path) => !isChannelPostImagePath(path, auth.context!.user.id, channelId, postId))) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Add a caption or choose up to 10 channel images." }, { status: 400 });
  }
  const uniqueImagePaths = [...new Set(imagePaths as string[])];
  if (uniqueImagePaths.length !== imagePaths.length) return NextResponse.json({ error: "INVALID_INPUT", message: "This carousel includes a duplicate image." }, { status: 400 });
  const channel = await auth.context.supabase.from("channels").select("id")
    .eq("id", channelId).eq("owner_id", auth.context.user.id).maybeSingle();
  if (channel.error) return databaseErrorResponse("We could not check channel access.");
  if (!channel.data) return NextResponse.json({ error: "CHANNEL_NOT_FOUND", message: "You can post only to a channel you manage." }, { status: 403 });
  if (uniqueImagePaths.length) {
    const folder = `${auth.context.user.id}/${channelId}/${postId}`;
    const { data: storedObjects, error: storageError } = await auth.context.supabase.storage.from("channel-media").list(folder, { limit: 20 });
    if (storageError) return databaseErrorResponse("We could not verify the channel images.");
    const available = new Map((storedObjects ?? []).map((object) => [`${folder}/${object.name}`, Number(object.metadata?.size ?? 0)]));
    if (uniqueImagePaths.some((path) => !available.has(path))) {
      return NextResponse.json({ error: "MEDIA_NOT_FOUND", message: "Upload the selected images and try again." }, { status: 400 });
    }
    const totalBytes = uniqueImagePaths.reduce((sum, path) => sum + (available.get(path) ?? 0), 0);
    if (uniqueImagePaths.some((path) => (available.get(path) ?? 0) < 1 || (available.get(path) ?? 0) > 10 * 1024 * 1024) || totalBytes > 50 * 1024 * 1024) {
      return NextResponse.json({ error: "INVALID_MEDIA", message: "Each image must be under 10 MB and the full carousel under 50 MB." }, { status: 400 });
    }
  }
  const { data, error } = await auth.context.supabase.from("channel_posts")
    .insert({ id: postId, channel_id: channelId, author_id: auth.context.user.id, body: postBody, image_paths: uniqueImagePaths })
    .select("id,channel_id,author_id,body,image_paths,created_at,updated_at").single();
  if (error || !data) return databaseErrorResponse("We could not publish this channel post. Please try again.");
  const [post] = await attachChannelPostsMedia(auth.context.supabase, [data]);
  return NextResponse.json({ post }, { status: 201 });
}
