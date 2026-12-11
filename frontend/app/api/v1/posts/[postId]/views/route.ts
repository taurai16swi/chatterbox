import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid } from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ postId: string }> };

export async function POST(_request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { postId } = await params;
  if (!isUuid(postId)) return NextResponse.json({ error: "INVALID_INPUT", message: "That reel is invalid." }, { status: 400 });

  const { data, error } = await auth.context.supabase.rpc("record_reel_view", { target_post_id: postId });
  if (error) return databaseErrorResponse("We could not record this reel view.");
  return NextResponse.json({ counted: Boolean(data) });
}
