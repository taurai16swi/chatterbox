import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { data, error } = await auth.context.supabase.rpc("list_my_notifications", {
    notification_limit: 50,
  });
  if (error) return databaseErrorResponse("We could not load your notifications.");
  return NextResponse.json({ notifications: data ?? [] });
}

export async function PATCH(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  const markAll = body?.all === true;
  const input = body?.ids;
  const ids = Array.isArray(input) ? input : null;
  if (
    (markAll && input !== undefined) ||
    (!markAll && (!ids || ids.length < 1 || ids.length > 100 || !ids.every(isUuid)))
  ) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose notifications to mark as read." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("mark_my_notifications_read", {
    notification_ids: markAll ? null : ids,
  });
  if (error) return databaseErrorResponse("We could not update those notifications.");
  return NextResponse.json({ updated: data ?? 0 });
}
