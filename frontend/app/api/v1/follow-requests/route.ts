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

  const [requestsResult, followingResult] = await Promise.all([
    auth.context.supabase.rpc("list_my_follow_requests"),
    auth.context.supabase.rpc("list_my_following"),
  ]);
  if (requestsResult.error || followingResult.error) {
    return databaseErrorResponse("Follow requests are unavailable right now.");
  }
  return NextResponse.json({
    requests: requestsResult.data,
    followingIds: followingResult.data.map((row) => row.user_id),
  });
}

export async function PATCH(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  if (!isUuid(body?.requestId) || (body?.action !== "accepted" && body?.action !== "declined")) {
    return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a valid follow request." }, { status: 400 });
  }
  const { data, error } = await auth.context.supabase.rpc("respond_profile_follow_request", {
    target_request_id: body.requestId,
    should_accept: body.action === "accepted",
  });
  if (error) {
    if (error.code === "42501") {
      return NextResponse.json({ error: "REQUEST_UNAVAILABLE", message: "That follow request is unavailable." }, { status: 404 });
    }
    return databaseErrorResponse("We could not update this follow request.");
  }
  return NextResponse.json({ status: data });
}
