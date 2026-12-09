import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

type ProfilePhotoRow = { avatar_path: string | null };

export async function addProfilePhotoUrls<T extends ProfilePhotoRow>(
  supabase: SupabaseClient<Database>,
  profiles: T[],
): Promise<Array<T & { avatar_url: string | null }>> {
  const paths = Array.from(new Set(
    profiles.flatMap((profile) => profile.avatar_path ? [profile.avatar_path] : []),
  ));
  const urlsByPath = new Map<string, string>();

  if (paths.length > 0) {
    const { data, error } = await supabase.storage
      .from("profile-photos")
      .createSignedUrls(paths, 24 * 60 * 60);
    if (!error) {
      for (const item of data ?? []) {
        if (item.path && item.signedUrl) urlsByPath.set(item.path, item.signedUrl);
      }
    }
  }

  return profiles.map((profile) => ({
    ...profile,
    avatar_url: profile.avatar_path ? urlsByPath.get(profile.avatar_path) ?? null : null,
  }));
}
