import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";
import type {
  ConversationAccentColor,
  ConversationBackground,
} from "@/lib/supabase/database.types";

const accentColors: ConversationAccentColor[] = [
  "#5B4BDB",
  "#147D92",
  "#C44569",
  "#B56B16",
  "#36845B",
  "#455A7A",
];
const backgrounds: ConversationBackground[] = ["plain", "mist", "lavender", "sand", "night"];
const defaults = { accent_color: "#5B4BDB" as const, background: "night" as const };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId } = await params;
  if (!isUuid(conversationId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That conversation is invalid." },
      { status: 400 },
    );
  }

  const { data: membership, error: membershipError } = await auth.context.supabase
    .from("conversation_members")
    .select("user_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", auth.context.user.id)
    .is("left_at", null)
    .maybeSingle();
  if (membershipError) return databaseErrorResponse();
  if (!membership) {
    return NextResponse.json(
      { error: "CONVERSATION_NOT_FOUND", message: "That conversation is unavailable." },
      { status: 404 },
    );
  }

  const { data, error } = await auth.context.supabase
    .from("conversation_preferences")
    .select("accent_color,background,updated_at")
    .eq("conversation_id", conversationId)
    .eq("user_id", auth.context.user.id)
    .maybeSingle();
  if (error) return databaseErrorResponse("We could not load this chat's appearance.");
  return NextResponse.json({ preferences: { ...defaults, ...(data ?? {}) } });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId } = await params;
  const body = await readJsonBody(request);
  const accentColor = body?.accentColor;
  const background = body?.background;
  if (
    !isUuid(conversationId) ||
    !accentColors.includes(accentColor as ConversationAccentColor) ||
    !backgrounds.includes(background as ConversationBackground)
  ) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose a valid chat color and background." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase
    .from("conversation_preferences")
    .upsert(
      {
        conversation_id: conversationId,
        user_id: auth.context.user.id,
        accent_color: accentColor as ConversationAccentColor,
        background: background as ConversationBackground,
      },
      { onConflict: "conversation_id,user_id" },
    )
    .select("accent_color,background,updated_at")
    .single();
  if (error) {
    if (error.code === "42501") {
      return NextResponse.json(
        { error: "CONVERSATION_NOT_FOUND", message: "That conversation is unavailable." },
        { status: 404 },
      );
    }
    return databaseErrorResponse("We could not save this chat's appearance.");
  }
  return NextResponse.json({ preferences: data });
}
