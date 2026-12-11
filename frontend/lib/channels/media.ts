import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChannelPostRow, ChannelRow, Database } from "@/lib/supabase/database.types";

export const CHANNEL_MEDIA_BUCKET = "channel-media";
export const CHANNEL_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"] as const;
export const MAX_CHANNEL_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_CHANNEL_POST_IMAGES = 10;
export const MAX_CHANNEL_POST_MEDIA_BYTES = 50 * 1024 * 1024;

export type ChannelWithMedia = ChannelRow & {
  avatar_url: string | null;
  banner_url: string | null;
};

export type ChannelPostWithMedia = ChannelPostRow & {
  image_urls: string[];
};

export function isChannelImage(file: FormDataEntryValue | null): file is File {
  return typeof File !== "undefined" && file instanceof File && CHANNEL_IMAGE_MIME_TYPES.includes(file.type as typeof CHANNEL_IMAGE_MIME_TYPES[number]);
}

export function channelImageExtension(file: File) {
  switch (file.type) {
    case "image/jpeg": return "jpg";
    case "image/png": return "png";
    case "image/webp": return "webp";
    case "image/avif": return "avif";
    default: return "jpg";
  }
}

export function channelImageObjectPath(
  ownerId: string,
  channelId: string,
  stem: string,
  file: File,
) {
  return `${ownerId}/${channelId}/${stem}-${crypto.randomUUID()}.${channelImageExtension(file)}`;
}

export function isChannelAssetPath(path: unknown, ownerId: string, channelId: string, kind: "avatar" | "banner"): path is string {
  return typeof path === "string" && new RegExp(`^${ownerId}/${channelId}/${kind}-[0-9a-f-]{36}\\.(jpg|png|webp|avif)$`).test(path);
}

export function isChannelPostImagePath(path: unknown, ownerId: string, channelId: string, postId: string): path is string {
  return typeof path === "string" && new RegExp(`^${ownerId}/${channelId}/${postId}/image-[1-9][0-9]*-[0-9a-f-]{36}\\.(jpg|png|webp|avif)$`).test(path);
}

async function createSignedUrlMap(supabase: SupabaseClient<Database>, paths: string[]) {
  const uniquePaths = [...new Set(paths.filter(Boolean))];
  if (uniquePaths.length === 0) return new Map<string, string>();
  const signed = new Map<string, string>();
  for (let offset = 0; offset < uniquePaths.length; offset += 100) {
    const { data } = await supabase.storage.from(CHANNEL_MEDIA_BUCKET).createSignedUrls(uniquePaths.slice(offset, offset + 100), 60 * 60);
    for (const item of data ?? []) if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
  }
  return signed;
}

export async function attachChannelMedia(supabase: SupabaseClient<Database>, channel: ChannelRow): Promise<ChannelWithMedia> {
  const [result] = await attachChannelsMedia(supabase, [channel]);
  return result;
}

export async function attachChannelsMedia(supabase: SupabaseClient<Database>, channels: ChannelRow[]): Promise<ChannelWithMedia[]> {
  const signed = await createSignedUrlMap(supabase, channels.flatMap((channel) => [channel.avatar_path ?? "", channel.banner_path ?? ""]));
  return channels.map((channel) => ({
    ...channel,
    avatar_url: channel.avatar_path ? signed.get(channel.avatar_path) ?? null : null,
    banner_url: channel.banner_path ? signed.get(channel.banner_path) ?? null : null,
  }));
}

export async function attachChannelPostsMedia(supabase: SupabaseClient<Database>, posts: ChannelPostRow[]): Promise<ChannelPostWithMedia[]> {
  const signed = await createSignedUrlMap(supabase, posts.flatMap((post) => post.image_paths));
  return posts.map((post) => ({
    ...post,
    image_urls: post.image_paths.map((path) => signed.get(path)).filter((url): url is string => Boolean(url)),
  }));
}
