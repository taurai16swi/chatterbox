import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  readJsonBody,
} from "@/lib/supabase/request";
import { addProfilePhotoUrls } from "@/lib/supabase/profile-photos";

const profileFields =
  "id,display_name,chatter_tag,chatter_tag_updated_at,avatar_path,about,links";
const tagPattern = /^[a-z0-9][a-z0-9_.-]{2,29}$/;
const avatarPathPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|avif)$/i;

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { data, error } = await auth.context.supabase
    .from("profiles")
    .select(profileFields)
    .eq("id", auth.context.user.id)
    .maybeSingle();
  if (error) return databaseErrorResponse();
  if (!data) {
    return NextResponse.json(
      { error: "PROFILE_NOT_FOUND", message: "Your profile is not ready yet." },
      { status: 404 },
    );
  }
  const [profile] = await addProfilePhotoUrls(auth.context.supabase, [data]);
  return NextResponse.json({ profile });
}

export async function PATCH(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  if (!body || !("displayName" in body) || !("chatterTag" in body)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Enter a display name and ChatterTag." },
      { status: 400 },
    );
  }

  const displayName =
    typeof body.displayName === "string" ? body.displayName.trim() : "";
  const chatterTag =
    typeof body.chatterTag === "string"
      ? body.chatterTag.trim().replace(/^@/, "").toLowerCase()
      : "";

  if (
    displayName.length < 1 ||
    displayName.length > 80 ||
    !tagPattern.test(chatterTag)
  ) {
    return NextResponse.json(
      {
        error: "INVALID_INPUT",
        message:
          "Use a 1–80 character display name and a 3–30 character ChatterTag with letters, numbers, dots, underscores or hyphens.",
      },
      { status: 400 },
    );
  }

  if (
    ("about" in body &&
      (typeof body.about !== "string" || body.about.length > 280)) ||
    ("avatarPath" in body &&
      body.avatarPath !== null &&
      (typeof body.avatarPath !== "string" ||
        !avatarPathPattern.test(body.avatarPath) ||
        !body.avatarPath.startsWith(`${auth.context.user.id}/`)))
  ) {
    return NextResponse.json(
      {
        error: "INVALID_INPUT",
        message: "Your bio must be 280 characters or less, and choose a valid profile photo.",
      },
      { status: 400 },
    );
  }

  if ("links" in body && (!Array.isArray(body.links) || body.links.length > 5 || body.links.some((value) => {
    if (typeof value !== "string" || value.length > 300) return true;
    try {
      const parsed = new URL(value);
      return parsed.protocol !== "https:" || !parsed.hostname || parsed.username.length > 0 || parsed.password.length > 0;
    } catch {
      return true;
    }
  }))) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Add up to five valid HTTPS links." }, { status: 400 });
  }

  const { data: currentProfile, error: currentProfileError } = await auth.context.supabase
    .from("profiles")
    .select("chatter_tag,chatter_tag_updated_at")
    .eq("id", auth.context.user.id)
    .maybeSingle();
  if (currentProfileError) return databaseErrorResponse();

  if (
    currentProfile?.chatter_tag &&
    currentProfile.chatter_tag !== chatterTag &&
    Date.parse(currentProfile.chatter_tag_updated_at) + 30 * 24 * 60 * 60 * 1000 > Date.now()
  ) {
    const availableAt = new Date(
      Date.parse(currentProfile.chatter_tag_updated_at) + 30 * 24 * 60 * 60 * 1000,
    ).toISOString();
    return NextResponse.json(
      {
        error: "CHATTER_TAG_COOLDOWN",
        message: `You can change your ChatterTag again on ${new Date(availableAt).toLocaleDateString()}.`,
        availableAt,
      },
      { status: 429 },
    );
  }

  const profileUpdate = {
    id: auth.context.user.id,
    display_name: displayName,
    chatter_tag: chatterTag,
    ...(typeof body.about === "string" ? { about: body.about.trim() } : {}),
    ...(Array.isArray(body.links) ? { links: body.links.map((link) => String(link).trim()) } : {}),
    ...(typeof body.avatarPath === "string" || body.avatarPath === null
      ? { avatar_path: body.avatarPath }
      : {}),
  };

  const { data, error } = await auth.context.supabase
    .from("profiles")
    .upsert(
      profileUpdate,
      { onConflict: "id" },
    )
    .select(profileFields)
    .single();

  if (error?.code === "23505") {
    const detail = `${error.message ?? ""} ${error.details ?? ""}`.toLowerCase();
    const displayNameTaken = detail.includes("profiles_display_name_normalized_unique_idx");
    return NextResponse.json({
      error: displayNameTaken ? "DISPLAY_NAME_TAKEN" : "CHATTER_TAG_TAKEN",
      message: displayNameTaken
        ? "That display name is already in use. Choose another one."
        : "That ChatterTag is already in use.",
    }, { status: 409 });
  }
  if (error?.message?.includes("CHATTER_TAG_COOLDOWN")) {
    return NextResponse.json(
      {
        error: "CHATTER_TAG_COOLDOWN",
        message: "Your ChatterTag can only be changed once every 30 days.",
      },
      { status: 429 },
    );
  }
  if (error || !data) return databaseErrorResponse();

  const [profile] = await addProfilePhotoUrls(auth.context.supabase, [data]);
  return NextResponse.json({ profile });
}
