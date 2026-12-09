import { NextRequest, NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
} from "@/lib/supabase/request";
import { addProfilePhotoUrls } from "@/lib/supabase/profile-photos";

export async function GET(request: NextRequest) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 80 || /[\u0000-\u001f]/.test(query)) {
    return NextResponse.json(
      { error: "INVALID_SEARCH", message: "Enter at least two letters or ChatterTag characters." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("search_profiles", {
    search_prefix: query,
    result_limit: 20,
  });
  if (error) return databaseErrorResponse("We could not search profiles right now.");

  const profiles = await addProfilePhotoUrls(auth.context.supabase, data);
  return NextResponse.json({ profiles });
}
