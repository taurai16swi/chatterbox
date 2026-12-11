import { NextResponse } from "next/server";
import { attachChannelMedia, isChannelAssetPath } from "@/lib/channels/media";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ channelId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { channelId } = await params;
  if (!isUuid(channelId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That channel is invalid." }, { status: 400 });
  const { data, error } = await auth.context.supabase.from("channels")
    .select("id,owner_id,name,slug,description,avatar_path,banner_path,created_at,updated_at").eq("id", channelId).maybeSingle();
  if (error) return databaseErrorResponse("We could not load that channel.");
  if (!data) return NextResponse.json({ error: "CHANNEL_NOT_FOUND", message: "That channel is unavailable." }, { status: 404 });
  const follow = await auth.context.supabase.from("channel_followers").select("channel_id")
    .eq("channel_id", channelId).eq("user_id", auth.context.user.id).maybeSingle();
  if (follow.error) return databaseErrorResponse("We could not load channel follows.");
  return NextResponse.json({ channel: {
    ...await attachChannelMedia(auth.context.supabase, data),
    is_owner: data.owner_id === auth.context.user.id,
    is_following: Boolean(follow.data),
  } });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { channelId } = await params;
  if (!isUuid(channelId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That channel is invalid." }, { status: 400 });
  const body = await readJsonBody(request);
  const name = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const avatarPath = typeof body?.avatar_path === "string" ? body.avatar_path : undefined;
  const bannerPath = typeof body?.banner_path === "string" ? body.banner_path : undefined;
  if (name.length < 2 || name.length > 80 || description.length > 500
    || (avatarPath !== undefined && !isChannelAssetPath(avatarPath, auth.context.user.id, channelId, "avatar"))
    || (bannerPath !== undefined && !isChannelAssetPath(bannerPath, auth.context.user.id, channelId, "banner"))) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Use a channel name from 2 to 80 characters and a description up to 500 characters." }, { status: 400 });
  }
  const { data: current, error: currentError } = await auth.context.supabase.from("channels")
    .select("id,owner_id,name,slug,description,avatar_path,banner_path,created_at,updated_at")
    .eq("id", channelId).eq("owner_id", auth.context.user.id).maybeSingle();
  if (currentError) return databaseErrorResponse("We could not load that channel for editing.");
  if (!current) return NextResponse.json({ error: "CHANNEL_NOT_FOUND", message: "That channel is unavailable or you do not manage it." }, { status: 404 });
  const proposedPaths = [avatarPath, bannerPath].filter((path): path is string => Boolean(path));
  for (const path of proposedPaths) {
    const kind = path === avatarPath ? "avatar" : "banner";
    const { data: objects, error: storageError } = await auth.context.supabase.storage.from("channel-media")
      .list(`${auth.context.user.id}/${channelId}`, { limit: 20, search: `${kind}-` });
    if (storageError) return databaseErrorResponse("We could not verify the channel photos.");
    if (!(objects ?? []).some((object) => `${auth.context!.user.id}/${channelId}/${object.name}` === path)) {
      return NextResponse.json({ error: "MEDIA_NOT_FOUND", message: "Upload the selected channel image and try again." }, { status: 400 });
    }
  }
  const updates = {
    name,
    description,
    ...(avatarPath ? { avatar_path: avatarPath } : {}),
    ...(bannerPath ? { banner_path: bannerPath } : {}),
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await auth.context.supabase.from("channels").update(updates)
    .eq("id", channelId).eq("owner_id", auth.context.user.id)
    .select("id,owner_id,name,slug,description,avatar_path,banner_path,created_at,updated_at").maybeSingle();
  if (error) return databaseErrorResponse("We could not update this channel.");
  if (!data) return NextResponse.json({ error: "CHANNEL_NOT_FOUND", message: "That channel is unavailable or you do not manage it." }, { status: 404 });
  const replacedPaths = [avatarPath && current.avatar_path, bannerPath && current.banner_path]
    .filter((path): path is string => Boolean(path));
  if (replacedPaths.length) await auth.context.supabase.storage.from("channel-media").remove(replacedPaths);
  return NextResponse.json({ channel: { ...await attachChannelMedia(auth.context.supabase, data), is_owner: true, is_following: false } });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { channelId } = await params;
  if (!isUuid(channelId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That channel is invalid." }, { status: 400 });
  const { data: channel, error: channelError } = await auth.context.supabase.from("channels")
    .select("id,avatar_path,banner_path").eq("id", channelId).eq("owner_id", auth.context.user.id).maybeSingle();
  if (channelError) return databaseErrorResponse("We could not load that channel.");
  if (!channel) return NextResponse.json({ error: "CHANNEL_NOT_FOUND", message: "That channel is unavailable or you do not manage it." }, { status: 404 });
  const { data: posts, error: postsError } = await auth.context.supabase.from("channel_posts").select("image_paths").eq("channel_id", channelId);
  if (postsError) return databaseErrorResponse("We could not prepare this channel for deletion.");
  const paths = [channel.avatar_path, channel.banner_path, ...(posts ?? []).flatMap((post) => post.image_paths)].filter((path): path is string => Boolean(path));
  const { data: deleted, error: deleteError } = await auth.context.supabase.from("channels").delete()
    .eq("id", channelId).eq("owner_id", auth.context.user.id).select("id").maybeSingle();
  if (deleteError) return databaseErrorResponse("We could not delete this channel.");
  if (!deleted) return NextResponse.json({ error: "CHANNEL_NOT_FOUND", message: "That channel is unavailable or you do not manage it." }, { status: 404 });
  if (paths.length) await auth.context.supabase.storage.from("channel-media").remove(paths);
  return NextResponse.json({ deleted: true });
}
