import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext, readJsonBody } from "@/lib/supabase/request";

const visibilityOptions = new Set(["everyone", "contacts", "nobody"]);
const fields = "last_seen_visibility,online_visibility,profile_photo_visibility,about_visibility,read_receipts_enabled";
type PrivacySettings = {
  last_seen_visibility: "everyone" | "contacts" | "nobody";
  online_visibility: "everyone" | "contacts" | "nobody";
  profile_photo_visibility: "everyone" | "contacts" | "nobody";
  about_visibility: "everyone" | "contacts" | "nobody";
  read_receipts_enabled: boolean;
};

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { data, error } = await auth.context.supabase.from("user_settings").select(fields)
    .eq("user_id", auth.context.user.id).maybeSingle();
  if (error || !data) return databaseErrorResponse("We could not load privacy settings.");
  return NextResponse.json({ settings: data });
}

export async function PATCH(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const body = await readJsonBody(request);
  if (!body) return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a privacy setting." }, { status: 400 });
  const changes: Partial<PrivacySettings> = {};
  for (const field of ["last_seen_visibility", "online_visibility", "profile_photo_visibility", "about_visibility"] as const) {
    if (field in body) {
      if (typeof body[field] !== "string" || !visibilityOptions.has(body[field] as string)) {
        return NextResponse.json({ error: "INVALID_INPUT", message: "Choose Everyone, contacts, or Nobody." }, { status: 400 });
      }
      changes[field] = body[field] as PrivacySettings[typeof field];
    }
  }
  if ("read_receipts_enabled" in body) {
    if (typeof body.read_receipts_enabled !== "boolean") return NextResponse.json({ error: "INVALID_INPUT", message: "Choose whether read receipts are on." }, { status: 400 });
    changes.read_receipts_enabled = body.read_receipts_enabled;
  }
  if (!Object.keys(changes).length) return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a privacy setting." }, { status: 400 });

  const { data, error } = await auth.context.supabase.from("user_settings").update(changes)
    .eq("user_id", auth.context.user.id).select(fields).maybeSingle();
  if (error || !data) return databaseErrorResponse("We could not save privacy settings.");
  return NextResponse.json({ settings: data });
}
