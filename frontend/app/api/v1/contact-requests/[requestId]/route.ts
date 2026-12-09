import { NextResponse } from "next/server";
import {
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { requestId } = await params;
  if (!isUuid(requestId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That contact request is invalid." },
      { status: 400 },
    );
  }

  const body = await readJsonBody(request);
  if (!body || (body.action !== "accepted" && body.action !== "declined")) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose whether to accept or decline." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase
    .from("contact_requests")
    .update({ status: body.action })
    .eq("id", requestId)
    .eq("to_user_id", auth.context.user.id)
    .eq("status", "pending")
    .select("id,status")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "REQUEST_UNAVAILABLE", message: "That contact request could not be updated." },
      { status: 403 },
    );
  }
  if (!data) {
    return NextResponse.json(
      { error: "REQUEST_NOT_FOUND", message: "That contact request is no longer available." },
      { status: 404 },
    );
  }
  return NextResponse.json({ request: data });
}
