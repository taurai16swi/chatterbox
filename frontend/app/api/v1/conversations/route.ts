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

  const { data, error } = await auth.context.supabase.rpc("list_my_conversations");
  if (error) return databaseErrorResponse();
  const memberControlsResult = await auth.context.supabase
    .from("conversation_members")
    .select("conversation_id,muted_until,archived_at,cleared_at")
    .eq("user_id", auth.context.user.id)
    .is("left_at", null);
  let memberControls = memberControlsResult.data;
  if (memberControlsResult.error) {
    const legacy = await auth.context.supabase
      .from("conversation_members")
      .select("conversation_id,muted_until,archived_at")
      .eq("user_id", auth.context.user.id)
      .is("left_at", null);
    if (legacy.error) return databaseErrorResponse();
    memberControls = legacy.data.map((member) => ({ ...member, cleared_at: null }));
  }
  const conversationIds = data.map((conversation) => conversation.conversation_id);
  const behaviorResult = conversationIds.length > 0
    ? await auth.context.supabase.from("conversations").select("id,message_expiry_seconds,incognito_mode").in("id", conversationIds)
    : { data: [], error: null };
  const behaviorById = new Map((behaviorResult.data ?? []).map((item) => [item.id, item]));
  const membersById = new Map((memberControls ?? []).map((member) => [member.conversation_id, member]));
  const summaries = data.map((conversation) => {
    const member = membersById.get(conversation.conversation_id);
    const behavior = behaviorById.get(conversation.conversation_id);
    return {
      ...conversation,
      muted_until: member?.muted_until ?? null,
      archived_at: member?.archived_at ?? null,
      cleared_at: member?.cleared_at ?? null,
      message_expiry_seconds: behavior?.message_expiry_seconds ?? null,
      incognito_mode: behavior?.incognito_mode ?? false,
    };
  });
  const conversations = await addProfilePhotoUrls(
    auth.context.supabase,
    summaries.map((conversation) => ({ ...conversation, avatar_path: conversation.other_avatar_path })),
  );
  return NextResponse.json({
    conversations: conversations.map(({ avatar_url, ...conversation }) => ({
      ...conversation,
      other_avatar_url: avatar_url,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  if (body?.type === "group") {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const submittedMemberIds = Array.isArray(body.memberIds) ? body.memberIds : [];
    const normalizedMemberIds = submittedMemberIds
      .filter(isUuid)
      .map((memberId) => memberId.toLowerCase());
    if (
      title.length < 1 ||
      title.length > 80 ||
      normalizedMemberIds.length !== submittedMemberIds.length ||
      normalizedMemberIds.length < 2 ||
      normalizedMemberIds.length > 49 ||
      new Set(normalizedMemberIds).size !== normalizedMemberIds.length ||
      normalizedMemberIds.includes(auth.context.user.id.toLowerCase())
    ) {
      return NextResponse.json(
        { error: "INVALID_INPUT", message: "Choose a group name and at least two different contacts." },
        { status: 400 },
      );
    }

    const { data, error } = await auth.context.supabase.rpc("create_conversation", {
      requested_type: "group",
      requested_title: title,
      requested_member_ids: normalizedMemberIds,
    });
    if (error) {
      return NextResponse.json(
        { error: "GROUP_UNAVAILABLE", message: "Groups can only include accepted contacts." },
        { status: 403 },
      );
    }
    return NextResponse.json({ conversationId: data }, { status: 201 });
  }

  if (!body || !("otherUserId" in body) || !isUuid(body.otherUserId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose a valid contact." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("create_conversation", {
    requested_type: "direct",
    requested_title: null,
    requested_member_ids: [body.otherUserId],
  });
  if (error) {
    return NextResponse.json(
      { error: "CONVERSATION_UNAVAILABLE", message: "You can only message an accepted contact." },
      { status: 403 },
    );
  }
  await auth.context.supabase.rpc("set_conversation_archived", {
    target_conversation_id: data,
    requested_archived: false,
  });
  return NextResponse.json({ conversationId: data });
}
