import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  if (
    !body ||
    !Array.isArray(body.messageIds) ||
    body.messageIds.length < 1 ||
    body.messageIds.length > 100 ||
    !body.messageIds.every(isUuid) ||
    typeof body.read !== "boolean"
  ) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "The receipt update is invalid." },
      { status: 400 },
    );
  }

  const { error } = await auth.context.supabase.rpc("record_message_receipts", {
    requested_message_ids: body.messageIds,
    mark_as_read: body.read,
  });
  if (error) {
    return databaseErrorResponse("Message status could not be updated.");
  }
  return NextResponse.json({ ok: true });
}
