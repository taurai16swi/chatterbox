import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
} from "@/lib/supabase/request";
import { addProfilePhotoUrls } from "@/lib/supabase/profile-photos";
import type { ProfileConnection } from "@/lib/supabase/database.types";

type RouteContext = { params: Promise<{ userId: string }> };
const PAGE_SIZE = 30;

export async function GET(request: Request, { params }: RouteContext) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { userId } = await params;
  if (!isUuid(userId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That profile is invalid." },
      { status: 400 },
    );
  }

  const search = new URL(request.url).searchParams;
  const listType = search.get("type");
  const rawOffset = search.get("offset") ?? "0";

  if (listType !== "followers" && listType !== "following") {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose followers or following." },
      { status: 400 },
    );
  }
  if (!/^(0|[1-9]\d*)$/.test(rawOffset)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That list position is invalid." },
      { status: 400 },
    );
  }

  const offset = Number(rawOffset);
  if (!Number.isSafeInteger(offset) || offset > 1_000_000) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That list position is too large." },
      { status: 400 },
    );
  }

  const supabase = auth.context.supabase;
  const { data, error } = await supabase.rpc("list_profile_connections", {
    target_user_id: userId,
    list_type: listType,
    requested_limit: PAGE_SIZE + 1,
    requested_offset: offset,
  });

  if (error?.code === "42501") {
    return NextResponse.json(
      {
        error: "FOLLOW_REQUIRED",
        message: "An accepted follow connection is required to view this list.",
      },
      { status: 403 },
    );
  }
  if (error?.code === "P0002") {
    return NextResponse.json(
      { error: "PROFILE_UNAVAILABLE", message: "That profile is unavailable." },
      { status: 404 },
    );
  }
  if (error) {
    return databaseErrorResponse("We could not load this list right now.");
  }

  const rows = (data ?? []) as ProfileConnection[];
  const withPhotos = await addProfilePhotoUrls(supabase, rows);

  return NextResponse.json({
    connections: withPhotos.slice(0, PAGE_SIZE),
    hasMore: rows.length > PAGE_SIZE,
  });
}