import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
} from "@/lib/supabase/request";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ storyId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { storyId } = await params;
  if (!isUuid(storyId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That story is invalid." },
      { status: 400 },
    );
  }

  const { error } = await auth.context.supabase
    .from("story_views")
    .insert({ story_id: storyId, viewer_id: auth.context.user.id });
  if (error && error.code !== "23505") {
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "STORY_UNAVAILABLE", message: "That story is no longer available." },
        { status: 404 },
      );
    }
    return databaseErrorResponse("We could not record that story view.");
  }

  return NextResponse.json({ viewed: true });
}
