import { NextResponse } from "next/server";
import { getAuthenticatedContext, readJsonBody } from "@/lib/supabase/request";
import { kyleDatabaseError } from "@/lib/kyle/http";

export async function GET() {
  const { context, response } = await getAuthenticatedContext();
  if (response) return response;

  const { data, error } = await context.supabase
    .from("kyle_preferences")
    .select("user_id,ai_data_consent_at,memory_enabled,memory_notes,created_at,updated_at")
    .eq("user_id", context.user.id)
    .maybeSingle();
  if (error) return kyleDatabaseError(error);
  return NextResponse.json({
    aiConsent: Boolean(data?.ai_data_consent_at),
    memoryEnabled: data?.memory_enabled ?? false,
    memoryNotes: data?.memory_notes ?? "",
  });
}

export async function PATCH(request: Request) {
  const { context, response } = await getAuthenticatedContext();
  if (response) return response;
  const body = await readJsonBody(request, 20_000);
  if (!body) return NextResponse.json({ message: "That settings request was too large or invalid." }, { status: 400 });

  const { data: current, error: readError } = await context.supabase
    .from("kyle_preferences")
    .select("user_id,ai_data_consent_at,memory_enabled,memory_notes,created_at,updated_at")
    .eq("user_id", context.user.id)
    .maybeSingle();
  if (readError) return kyleDatabaseError(readError);

  if (body.aiConsent !== undefined && typeof body.aiConsent !== "boolean") {
    return NextResponse.json({ message: "Choose whether to allow Kyle to use its AI provider." }, { status: 400 });
  }
  if (body.memoryEnabled !== undefined && typeof body.memoryEnabled !== "boolean") {
    return NextResponse.json({ message: "Choose whether Kyle can use your saved notes." }, { status: 400 });
  }
  if (body.memoryNotes !== undefined && (typeof body.memoryNotes !== "string" || body.memoryNotes.length > 4000)) {
    return NextResponse.json({ message: "Kyle's notes must be 4,000 characters or fewer." }, { status: 400 });
  }

  const aiConsent = body.aiConsent === undefined ? Boolean(current?.ai_data_consent_at) : body.aiConsent;
  const memoryEnabled = body.aiConsent === false
    ? false
    : body.memoryEnabled === undefined
      ? current?.memory_enabled ?? false
      : body.memoryEnabled;
  if (memoryEnabled && !aiConsent) {
    return NextResponse.json({ message: "Allow AI use before enabling Kyle's saved notes." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const values = {
    user_id: context.user.id,
    ai_data_consent_at: aiConsent ? current?.ai_data_consent_at ?? now : null,
    memory_enabled: memoryEnabled,
    memory_notes: body.aiConsent === false ? "" : typeof body.memoryNotes === "string" ? body.memoryNotes.trim() : current?.memory_notes ?? "",
    updated_at: now,
  };
  const { data, error } = await context.supabase
    .from("kyle_preferences")
    .upsert(values, { onConflict: "user_id" })
    .select("user_id,ai_data_consent_at,memory_enabled,memory_notes,created_at,updated_at")
    .single();
  if (error) return kyleDatabaseError(error);
  return NextResponse.json({
    aiConsent: Boolean(data.ai_data_consent_at),
    memoryEnabled: data.memory_enabled,
    memoryNotes: data.memory_notes,
  });
}
