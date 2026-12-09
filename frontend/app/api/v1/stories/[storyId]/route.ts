import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
} from "@/lib/supabase/request";

export async function DELETE(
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

  const { data, error } = await auth.context.supabase
    .from("user_stories")
    .delete()
    .eq("id", storyId)
    .select("media_path")
    .maybeSingle();
  if (error) return databaseErrorResponse("We could not delete that story.");
  if (!data) {
    return NextResponse.json(
      { error: "STORY_NOT_FOUND", message: "That story is no longer available." },
      { status: 404 },
    );
  }

  if (data.media_path) {
    await auth.context.supabase.storage.from("user-stories").remove([data.media_path]);
  }
  return NextResponse.json({ deleted: true });
}
