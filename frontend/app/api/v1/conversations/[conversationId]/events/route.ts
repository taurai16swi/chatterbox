import { NextResponse } from "next/server";
import {
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId } = await params;
  const body = await readJsonBody(request);
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const location = typeof body?.location === "string" ? body.location.trim() : "";
  const startsAt = typeof body?.startsAt === "string" ? Date.parse(body.startsAt) : Number.NaN;

  if (
    !isUuid(conversationId) ||
    !isUuid(body?.clientMessageId) ||
    title.length < 1 || title.length > 100 ||
    description.length > 500 ||
    location.length > 160 ||
    !Number.isFinite(startsAt) ||
    startsAt < Date.now() - 24 * 60 * 60 * 1000 ||
    startsAt > Date.now() + 5 * 365 * 24 * 60 * 60 * 1000
  ) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Check the event name, details and date." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("create_conversation_event", {
    requested_conversation_id: conversationId,
    requested_client_message_id: body.clientMessageId,
    requested_title: title,
    requested_description: description,
    requested_location: location,
    requested_starts_at: new Date(startsAt).toISOString(),
  });

  if (error) {
    const unavailable = error.code === "42501";
    return NextResponse.json(
      {
        error: unavailable ? "CONVERSATION_UNAVAILABLE" : "EVENT_UNAVAILABLE",
        message: unavailable
          ? "That conversation is unavailable."
          : "We could not create that event. Please check the details and try again.",
      },
      { status: unavailable ? 403 : 400 },
    );
  }

  return NextResponse.json({ event: data }, { status: 201 });
}
