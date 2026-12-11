import { NextResponse } from "next/server";
import { attachChannelMedia, attachChannelsMedia } from "@/lib/channels/media";
import { databaseErrorResponse, getAuthenticatedContext, readJsonBody } from "@/lib/supabase/request";

function makeSlug(name: string) {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/g, "") || "campus-channel";
}

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { data, error } = await auth.context.supabase.from("channels")
    .select("id,owner_id,name,slug,description,avatar_path,banner_path,created_at,updated_at")
    .order("created_at", { ascending: false }).limit(100);
  if (error) return databaseErrorResponse("We could not load channels.");
  const rows = data ?? [];
  const ids = rows.map((channel) => channel.id);
  const follows = ids.length
    ? await auth.context.supabase.from("channel_followers").select("channel_id").eq("user_id", auth.context.user.id).in("channel_id", ids)
    : { data: [], error: null };
  if (follows.error) return databaseErrorResponse("We could not load channel follows.");
  const followedIds = new Set((follows.data ?? []).map((follow) => follow.channel_id));
  const channelsWithMedia = await attachChannelsMedia(auth.context.supabase, rows);
  const channels = channelsWithMedia.map((channel) => ({
    ...channel,
    is_owner: channel.owner_id === auth.context!.user.id,
    is_following: followedIds.has(channel.id),
  }));
  return NextResponse.json({ channels });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const body = await readJsonBody(request);
  const name = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  if (name.length < 2 || name.length > 80 || description.length > 500) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Use a channel name from 2 to 80 characters and a description up to 500 characters." }, { status: 400 });
  }
  const { data, error } = await auth.context.supabase.from("channels").insert({
    owner_id: auth.context.user.id,
    name,
    slug: `${makeSlug(name).slice(0, 43).replace(/-+$/g, "")}-${crypto.randomUUID().slice(0, 6)}`,
    description,
    avatar_path: null,
    banner_path: null,
  }).select("id,owner_id,name,slug,description,avatar_path,banner_path,created_at,updated_at").single();
  if (error?.code === "23505") return NextResponse.json({ error: "CHANNEL_NAME_TAKEN", message: "A channel with that name already exists. Try a slightly different name." }, { status: 409 });
  if (error || !data) return databaseErrorResponse("We could not create this channel.");
  return NextResponse.json({ channel: { ...await attachChannelMedia(auth.context.supabase, data), is_owner: true, is_following: false } }, { status: 201 });
}
