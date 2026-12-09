import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

const allowedReactions = new Set(["👍", "❤️", "😂", "😮", "🎉", "🙏"]);

async function readReaction(
  request: Request,
  supabase: SupabaseClient<Database>,
) {
  const body = await readJsonBody(request);
  if (!body || typeof body.reaction !== "string") return null;
  if (allowedReactions.has(body.reaction)) return body.reaction;
  if (!isUuid(body.reaction)) return null;
  const { data, error } = await supabase
    .from("custom_emojis")
    .select("id")
    .eq("id", body.reaction)
    .maybeSingle();
  return error || !data ? null : body.reaction;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ conversationId: string; messageId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId, messageId } = await params;
  const reaction = await readReaction(request, auth.context.supabase);
  if (!isUuid(conversationId) || !isUuid(messageId) || !reaction) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose a valid message and reaction." },
      { status: 400 },
    );
  }

  const supabase = auth.context.supabase;
  const { data: existing, error: lookupError } = await supabase
    .from("message_reactions")
    .select("removed_at")
    .eq("conversation_id", conversationId)
    .eq("message_id", messageId)
    .eq("user_id", auth.context.user.id)
    .eq("reaction", reaction)
    .maybeSingle();
  if (lookupError) return databaseErrorResponse("We could not update that reaction.");
  if (existing?.removed_at === null) return NextResponse.json({ ok: true });

  if (existing) {
    const { error } = await supabase
      .from("message_reactions")
      .update({ removed_at: null })
      .eq("conversation_id", conversationId)
      .eq("message_id", messageId)
      .eq("user_id", auth.context.user.id)
      .eq("reaction", reaction);
    if (error) {
      return NextResponse.json(
        { error: "REACTION_UNAVAILABLE", message: "You cannot react to that message." },
        { status: 403 },
      );
    }
    return NextResponse.json({ ok: true });
  }

  const { error } = await supabase.from("message_reactions").insert({
    conversation_id: conversationId,
    message_id: messageId,
    user_id: auth.context.user.id,
    reaction,
  });
  if (error?.code === "23505") {
    const { error: activateError } = await supabase
      .from("message_reactions")
      .update({ removed_at: null })
      .eq("conversation_id", conversationId)
      .eq("message_id", messageId)
      .eq("user_id", auth.context.user.id)
      .eq("reaction", reaction);
    if (!activateError) return NextResponse.json({ ok: true });
  }
  if (error) {
    return NextResponse.json(
      { error: "REACTION_UNAVAILABLE", message: "You cannot react to that message." },
      { status: 403 },
    );
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ conversationId: string; messageId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId, messageId } = await params;
  const reaction = await readReaction(request, auth.context.supabase);
  if (!isUuid(conversationId) || !isUuid(messageId) || !reaction) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose a valid message and reaction." },
      { status: 400 },
    );
  }

  const { error } = await auth.context.supabase
    .from("message_reactions")
    .update({ removed_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("message_id", messageId)
    .eq("user_id", auth.context.user.id)
    .eq("reaction", reaction)
    .is("removed_at", null);
  if (error) return databaseErrorResponse("We could not remove that reaction.");
  return NextResponse.json({ ok: true });
}
