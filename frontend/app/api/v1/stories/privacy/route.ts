import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  readJsonBody,
} from "@/lib/supabase/request";
import type { StoryVisibility } from "@/lib/supabase/database.types";

const storyVisibilities = new Set<StoryVisibility>([
  "everyone",
  "contacts",
  "followers",
  "following",
  "nobody",
]);

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { data, error } = await auth.context.supabase
    .from("user_settings")
    .select("story_visibility")
    .eq("user_id", auth.context.user.id)
    .maybeSingle();
  if (error || !data) return databaseErrorResponse("We could not load status privacy.");
  return NextResponse.json({ visibility: data.story_visibility });
}

export async function PATCH(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  const visibilityValue = body?.visibility;
  if (typeof visibilityValue !== "string" || !storyVisibilities.has(visibilityValue as StoryVisibility)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose a valid status audience." },
      { status: 400 },
    );
  }
  const visibility = visibilityValue as StoryVisibility;

  const { data, error } = await auth.context.supabase
    .from("user_settings")
    .update({ story_visibility: visibility })
    .eq("user_id", auth.context.user.id)
    .select("story_visibility")
    .maybeSingle();
  if (error || !data) return databaseErrorResponse("We could not save status privacy.");
  return NextResponse.json({ visibility: data.story_visibility });
}
