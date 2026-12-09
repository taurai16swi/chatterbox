import { NextResponse } from "next/server";
import { databaseErrorResponse, getAuthenticatedContext } from "@/lib/supabase/request";

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { data, error } = await auth.context.supabase.rpc("list_my_contact_requests");
  if (error) return databaseErrorResponse();
  return NextResponse.json({ requests: data });
}
