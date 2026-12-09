
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";
import { addProfilePhotoUrls } from "@/lib/supabase/profile-photos";
import type { Database, ProfileDetails, ProfileFollowStatus } from "@/lib/supabase/database.types";

type RouteContext = { params: Promise<{ userId: string }> };
type FollowStateRow = { status: Exclude<ProfileFollowStatus, "unavailable">; request_id: string | null };

async function readFallbackProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
  chatterTag: string,
): Promise<{ profile: ProfileDetails | null; error?: { message: string } }> {
  const { data, error } = await supabase.rpc("search_profiles", {
    search_prefix: chatterTag,
    result_limit: 50,
  });
  if (error) return { profile: null, error };
  const profile = data.find((item) => item.id === userId);
  if (!profile) return { profile: null };

  const [withPhoto] = await addProfilePhotoUrls(supabase, [{
    user_id: profile.id,
    display_name: profile.display_name,
    chatter_tag: profile.chatter_tag,
    about: profile.about,
    avatar_path: profile.avatar_path,
    follower_count: null,
    following_count: null,
    is_following: false,
    follow_status: "unavailable" as const,
    follow_request_id: null,
    social_available: false,
    follow_available: false,
    can_view_connections: false,
  }]);
  return { profile: withPhoto };
}

async function readProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
  chatterTag: string,
): Promise<{ profile: ProfileDetails | null; error?: { code?: string; message: string } }> {
  const { data, error } = await supabase.rpc("get_profile_social", { target_user_id: userId });
  if (error || !data?.[0]) return readFallbackProfile(supabase, userId, chatterTag);

  const { data: followStateRows, error: followStateError } = await supabase.rpc(
    "get_profile_follow_state",
    { target_user_id: userId },
  );
  const { data: canViewConnections } = await supabase.rpc(
    "can_view_profile_connections",
    { target_user_id: userId },
  );
  const followState = followStateRows?.[0] as FollowStateRow | undefined;
  const profile = {
    ...data[0],
    follower_count: Number(data[0].follower_count),
    following_count: Number(data[0].following_count),
    is_following: followState?.status === "following",
    follow_status: followState?.status ?? "unavailable",
    follow_request_id: followState?.request_id ?? null,
    social_available: true,
    follow_available: !followStateError && Boolean(followState),
    can_view_connections: canViewConnections === true,
  } satisfies ProfileDetails;
  const [withPhoto] = await addProfilePhotoUrls(supabase, [profile]);
  return { profile: withPhoto };
}

export async function GET(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { userId } = await params;
  if (!isUuid(userId)) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "That profile is invalid." }, { status: 400 });
  }
  const chatterTag = new URL(request.url).searchParams.get("tag")?.trim().replace(/^@/, "") ?? "";
  if (!/^[a-z0-9][a-z0-9_.-]{2,29}$/i.test(chatterTag)) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "That profile could not be identified." }, { status: 400 });
  }

  const result = await readProfile(auth.context.supabase, userId, chatterTag);
  if (result.error) return databaseErrorResponse("We could not load this profile right now.");
  if (!result.profile) {
    return NextResponse.json({ error: "PROFILE_UNAVAILABLE", message: "That profile is unavailable." }, { status: 404 });
  }
  return NextResponse.json({ profile: result.profile });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { userId } = await params;
  const body = await readJsonBody(request);
  const action = body?.action;
  if (!isUuid(userId) || !["request", "cancel", "unfollow"].includes(String(action))) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a valid follow action." }, { status: 400 });
  }

  const { error } = action === "request"
    ? await auth.context.supabase.rpc("request_profile_follow", { target_user_id: userId })
    : action === "cancel"
      ? await auth.context.supabase.rpc("cancel_profile_follow_request", { target_user_id: userId })
      : await auth.context.supabase.rpc("unfollow_profile", { target_user_id: userId });
  if (error) {
    if (error.code === "P0002" || error.code === "42501") {
      return NextResponse.json({ error: "PROFILE_UNAVAILABLE", message: "That profile is unavailable." }, { status: 404 });
    }
    if (error.code === "22023") {
      return NextResponse.json({ error: "INVALID_INPUT", message: "You cannot follow yourself." }, { status: 400 });
    }
    return databaseErrorResponse("We could not update this follow request right now.");
  }

  const tag = typeof body?.chatterTag === "string" ? body.chatterTag : "";
  const result = await readProfile(auth.context.supabase, userId, tag);
  if (result.error) return databaseErrorResponse("Your request was saved, but the profile could not be refreshed.");
  if (!result.profile) {
    return NextResponse.json({ error: "PROFILE_UNAVAILABLE", message: "That profile is unavailable." }, { status: 404 });
  }
  return NextResponse.json({ profile: result.profile });
}
