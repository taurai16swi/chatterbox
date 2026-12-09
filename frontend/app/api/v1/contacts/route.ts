import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";
import { addProfilePhotoUrls } from "@/lib/supabase/profile-photos";

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { data, error } = await auth.context.supabase.rpc("list_my_contacts");
  if (error) return databaseErrorResponse();
  const contacts = await addProfilePhotoUrls(auth.context.supabase, data);
  return NextResponse.json({ contacts });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  if (!body || !("toUserId" in body) || !isUuid(body.toUserId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose a valid user to contact." },
      { status: 400 },
    );
  }
  if (body.toUserId === auth.context.user.id) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "You cannot add yourself as a contact." },
      { status: 400 },
    );
  }

  const firstUserId = auth.context.user.id < body.toUserId
    ? auth.context.user.id
    : body.toUserId;
  const secondUserId = auth.context.user.id < body.toUserId
    ? body.toUserId
    : auth.context.user.id;
  const { data: existingContact, error: contactError } = await auth.context.supabase
    .from("contacts")
    .select("user_a_id")
    .eq("user_a_id", firstUserId)
    .eq("user_b_id", secondUserId)
    .maybeSingle();
  if (contactError) return databaseErrorResponse();
  if (existingContact) {
    return NextResponse.json(
      { error: "ALREADY_CONTACTS", message: "You are already contacts." },
      { status: 409 },
    );
  }

  const { data, error } = await auth.context.supabase
    .from("contact_requests")
    .insert({
      from_user_id: auth.context.user.id,
      to_user_id: body.toUserId,
    })
    .select("id")
    .single();

  if (error?.code === "23505") {
    return NextResponse.json(
      { error: "REQUEST_PENDING", message: "A request is already pending." },
      { status: 409 },
    );
  }
  if (error) {
    return NextResponse.json(
      { error: "REQUEST_UNAVAILABLE", message: "That contact request could not be sent." },
      { status: 403 },
    );
  }

  return NextResponse.json({ requestId: data.id }, { status: 201 });
}
