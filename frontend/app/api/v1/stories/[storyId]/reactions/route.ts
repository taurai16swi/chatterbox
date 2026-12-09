import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

const quickReactions = new Set(["❤️", "😂", "🔥", "👏", "👍", "🥰", "😮", "🎉"]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ storyId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { storyId } = await params;
  const body = await readJsonBody(request);
  const reaction = typeof body?.reaction === "string" ? body.reaction : "";
  if (!isUuid(storyId) || !quickReactions.has(reaction)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose one of the available story reactions." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("toggle_story_reaction", {
    target_story_id: storyId,
    requested_reaction: reaction,
  });
  if (error?.code === "42501") {
    return NextResponse.json(
      { error: "STORY_UNAVAILABLE", message: "You cannot react to that story." },
      { status: 404 },
    );
  }
  if (error?.code === "22023") {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose one of the available story reactions." },
      { status: 400 },
    );
  }
  if (error) return databaseErrorResponse("We could not update that reaction.");
  return NextResponse.json({ reaction: data });
}
