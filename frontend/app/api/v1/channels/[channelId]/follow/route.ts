import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

type RouteContext = { params: Promise<{ channelId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { channelId } = await params;
  const body = await readJsonBody(request);
  if (!isUuid(channelId) || typeof body?.following !== "boolean") return NextResponse.json({ error: "INVALID_INPUT", message: "Choose whether to follow this channel." }, { status: 400 });
  if (body.following) {
    const { error } = await auth.context.supabase.from("channel_followers").upsert(
      { channel_id: channelId, user_id: auth.context.user.id }, { onConflict: "channel_id,user_id", ignoreDuplicates: true },
    );
    if (error) return databaseErrorResponse("We could not follow this channel.");
  } else {
    const { error } = await auth.context.supabase.from("channel_followers").delete()
      .eq("channel_id", channelId).eq("user_id", auth.context.user.id);
    if (error) return databaseErrorResponse("We could not unfollow this channel.");
  }
  return NextResponse.json({ following: body.following });
}
