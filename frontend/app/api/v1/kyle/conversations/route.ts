import { NextResponse } from "next/server";
import { getAuthenticatedContext, readJsonBody } from "@/lib/supabase/request";
import { kyleDatabaseError } from "@/lib/kyle/http";

export async function GET() {
  const { context, response } = await getAuthenticatedContext();
  if (response) return response;
  const { data, error } = await context.supabase
    .from("kyle_conversations")
    .select("id,title,created_at,updated_at")
    .eq("user_id", context.user.id)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) return kyleDatabaseError(error);
  return NextResponse.json({ conversations: data ?? [] });
}

export async function POST(request: Request) {
  const { context, response } = await getAuthenticatedContext();
  if (response) return response;
  const body = await readJsonBody(request, 4_096);
  if (!body) return NextResponse.json({ message: "That request was too large or invalid." }, { status: 400 });
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 160) : "New conversation";
  const { data, error } = await context.supabase
    .from("kyle_conversations")
    .insert({ user_id: context.user.id, title: title || "New conversation" })
    .select("id,title,created_at,updated_at")
    .single();
  if (error) return kyleDatabaseError(error);
  return NextResponse.json({ conversation: data }, { status: 201 });
}
