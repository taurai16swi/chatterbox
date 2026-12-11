import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  isUuid,
  readJsonBody,
} from "@/lib/supabase/request";
import type { Database, Json, MessageKind } from "@/lib/supabase/database.types";

const messageFields =
  "id,conversation_id,sender_id,client_message_id,body,created_at,edited_at,deleted_at,reply_to_message_id,story_reply_to_id,attachment_path,attachment_name,attachment_mime_type,attachment_size,expires_at,message_kind,metadata";
const messagePageSize = 50;

async function withAttachmentUrl(
  supabase: SupabaseClient<Database>,
  message: {
    attachment_path: string | null;
    attachment_mime_type: string | null;
    deleted_at: string | null;
  },
) {
  if (!message.attachment_path || message.deleted_at) return null;
  const isInlineMedia = /^image\/(jpeg|png|webp|gif|avif)$|^video\/(mp4|webm)$|^audio\//.test(
    message.attachment_mime_type ?? "",
  );
  const { data, error } = await supabase.storage
    .from("chat-uploads")
    .createSignedUrl(message.attachment_path, 60 * 60, { download: !isInlineMedia });
  return error ? null : data.signedUrl;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId } = await params;
  if (!isUuid(conversationId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That conversation is invalid." },
      { status: 400 },
    );
  }

  const { data: member, error: memberError } = await auth.context.supabase
    .from("conversation_members")
    .select("conversation_id,cleared_at")
    .eq("conversation_id", conversationId)
    .eq("user_id", auth.context.user.id)
    .is("left_at", null)
    .maybeSingle();
  if (memberError) return databaseErrorResponse();
  if (!member) {
    return NextResponse.json(
      { error: "CONVERSATION_NOT_FOUND", message: "That conversation is unavailable." },
      { status: 404 },
    );
  }

  const { error: expirationError } = await auth.context.supabase.rpc("purge_expired_chat_messages", {
    target_conversation_id: conversationId,
  });
  if (expirationError) return databaseErrorResponse("We could not refresh this conversation.");

  const { data: conversationMembers, error: conversationMembersError } =
    await auth.context.supabase.rpc("list_conversation_members", {
      target_conversation_id: conversationId,
    });
  if (conversationMembersError) {
    return databaseErrorResponse("We could not load conversation members.");
  }
  const displayNameByUser = new Map(
    conversationMembers.map((conversationMember) => [
      conversationMember.user_id,
      conversationMember.display_name,
    ]),
  );

  const before = request.nextUrl.searchParams.get("before");
  let beforeTimestamp: string | null = null;
  let beforeId: string | null = null;
  if (before) {
    const split = before.indexOf("|");
    const timestamp = split > 0 ? before.slice(0, split) : "";
    const id = split > 0 ? before.slice(split + 1) : "";
    const parsedTimestamp = new Date(timestamp);
    if (!Number.isFinite(parsedTimestamp.getTime()) || !isUuid(id)) {
      return NextResponse.json(
        { error: "INVALID_CURSOR", message: "That message page is invalid." },
        { status: 400 },
      );
    }
    beforeTimestamp = parsedTimestamp.toISOString();
    beforeId = id;
  }

  let query = auth.context.supabase
    .from("messages")
    .select(messageFields)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(messagePageSize + 1);
  if (beforeTimestamp && beforeId) {
    query = query.or(
      `created_at.lt.${beforeTimestamp},and(created_at.eq.${beforeTimestamp},id.lt.${beforeId})`,
    );
  }
  if (member.cleared_at) query = query.gt("created_at", member.cleared_at);

  const { data: rows, error } = await query;
  if (error) return databaseErrorResponse("We could not load this conversation.");

  const hasMore = rows.length > messagePageSize;
  const page = rows.slice(0, messagePageSize);
  const incomingIds = page
    .filter((message) => message.sender_id !== auth.context.user.id)
    .map((message) => message.id);

  if (incomingIds.length > 0 && !before) {
    const { error: receiptError } = await auth.context.supabase.rpc(
      "record_message_receipts",
      { requested_message_ids: incomingIds, mark_as_read: true },
    );
    if (receiptError) return databaseErrorResponse("Messages loaded, but read state could not be updated.");
  }

  const ownMessages = page.filter(
    (message) => message.sender_id === auth.context.user.id,
  );
  const viewOnceIds = page
    .filter((message) => message.message_kind === "view_once" && message.sender_id !== auth.context.user.id)
    .map((message) => message.id);
  const openedViewOnceIds = new Set<string>();
  if (viewOnceIds.length > 0) {
    const { data: viewOnceReceipts, error: viewOnceReceiptError } = await auth.context.supabase
      .from("view_once_message_receipts")
      .select("message_id")
      .eq("viewer_id", auth.context.user.id)
      .in("message_id", viewOnceIds);
    if (viewOnceReceiptError) return databaseErrorResponse("We could not load view-once state.");
    for (const receipt of viewOnceReceipts) openedViewOnceIds.add(receipt.message_id);
  }
  const reactionsByMessage = new Map<
    string,
    Map<string, { count: number; reactedByMe: boolean }>
  >();
  const reactionMessageIds = page
    .filter((message) => !message.deleted_at)
    .map((message) => message.id);
  if (reactionMessageIds.length > 0) {
    const { data: reactionRows, error: reactionsError } = await auth.context.supabase
      .from("message_reactions")
      .select("message_id,user_id,reaction")
      .in("message_id", reactionMessageIds)
      .is("removed_at", null);
    if (reactionsError) return databaseErrorResponse("We could not load message reactions.");
    for (const reaction of reactionRows) {
      const byReaction = reactionsByMessage.get(reaction.message_id) ?? new Map();
      const summary = byReaction.get(reaction.reaction) ?? { count: 0, reactedByMe: false };
      summary.count += 1;
      summary.reactedByMe ||= reaction.user_id === auth.context.user.id;
      byReaction.set(reaction.reaction, summary);
      reactionsByMessage.set(reaction.message_id, byReaction);
    }
  }
  const receiptByMessage = new Map<
    string,
    { delivered_at: string | null; read_at: string | null }
  >();
  if (ownMessages.length > 0) {
    const { data: receipts, error: receiptError } = await auth.context.supabase
      .from("message_receipts")
      .select("message_id,delivered_at,read_at")
      .in(
        "message_id",
        ownMessages.map((message) => message.id),
      );
    if (receiptError) return databaseErrorResponse("We could not load delivery status.");
    for (const receipt of receipts) {
      receiptByMessage.set(receipt.message_id, {
        delivered_at: receipt.delivered_at,
        read_at: receipt.read_at,
      });
    }
  }

  const replyIds = Array.from(new Set(
    page.flatMap((message) => message.reply_to_message_id ? [message.reply_to_message_id] : []),
  ));
  const replyById = new Map<string, {
    id: string;
    sender_id: string | null;
    body: string;
    deleted_at: string | null;
  }>();
  if (replyIds.length > 0) {
    const { data: replyRows, error: repliesError } = await auth.context.supabase
      .from("messages")
      .select("id,sender_id,body,deleted_at")
      .eq("conversation_id", conversationId)
      .in("id", replyIds);
    if (repliesError) return databaseErrorResponse("We could not load message replies.");
    for (const reply of replyRows) replyById.set(reply.id, reply);
  }

  const signedUrlByPath = new Map<string, string>();
  const attachedMessages = page.filter((message) => message.attachment_path && !message.deleted_at);
  const signedFiles = await Promise.all(attachedMessages.map(async (message) => ({
    path: message.attachment_path!,
    url: await withAttachmentUrl(auth.context.supabase, message),
  })));
  for (const file of signedFiles) {
    if (file.url) signedUrlByPath.set(file.path, file.url);
  }

  const eventByMessage = new Map<string, {
    id: string;
    title: string;
    description: string;
    location: string;
    starts_at: string;
  }>();
  if (page.length > 0) {
    const { data: eventRows, error: eventsError } = await auth.context.supabase
      .from("conversation_events")
      .select("id,message_id,title,description,location,starts_at")
      .eq("conversation_id", conversationId)
      .in("message_id", page.map((message) => message.id));
    if (eventsError) return databaseErrorResponse("We could not load conversation events.");
    for (const event of eventRows) {
      eventByMessage.set(event.message_id, {
        id: event.id,
        title: event.title,
        description: event.description,
        location: event.location,
        starts_at: event.starts_at,
      });
    }
  }

  const messages = page.reverse().map((message) => {
    const receipt = receiptByMessage.get(message.id);
    const repliedTo = message.reply_to_message_id
      ? replyById.get(message.reply_to_message_id)
      : undefined;
    return {
      ...message,
      sender_display_name: message.sender_id
        ? displayNameByUser.get(message.sender_id) ?? null
        : null,
      reactions: Array.from(
        reactionsByMessage.get(message.id)?.entries() ?? [],
        ([reaction, summary]) => ({ reaction, ...summary }),
      ),
      replyTo: repliedTo
        ? {
            ...repliedTo,
            sender_display_name: repliedTo.sender_id
              ? displayNameByUser.get(repliedTo.sender_id) ?? null
              : null,
          }
        : null,
      attachment_url: message.attachment_path
        ? signedUrlByPath.get(message.attachment_path) ?? null
        : null,
      event: eventByMessage.get(message.id) ?? null,
      view_once_opened: openedViewOnceIds.has(message.id),
      deliveryStatus:
        message.sender_id !== auth.context.user.id
          ? "received"
          : receipt?.read_at
            ? "read"
            : receipt?.delivered_at
              ? "delivered"
              : "sent",
    };
  });
  const oldest = page.at(-1);
  return NextResponse.json({
    messages,
    hasMore,
    nextCursor:
      hasMore && oldest ? `${oldest.created_at}|${oldest.id}` : null,
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { conversationId } = await params;
  if (!isUuid(conversationId)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That conversation is invalid." },
      { status: 400 },
    );
  }

  const { data: member, error: memberError } = await auth.context.supabase
    .from("conversation_members")
    .select("conversation_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", auth.context.user.id)
    .is("left_at", null)
    .maybeSingle();
  if (memberError) return databaseErrorResponse("We could not check this conversation.");
  if (!member) {
    return NextResponse.json(
      { error: "CONVERSATION_NOT_FOUND", message: "That conversation is unavailable." },
      { status: 404 },
    );
  }

  const body = await readJsonBody(request);
  const text = body && "body" in body && typeof body.body === "string"
    ? body.body.trim()
    : "";
  const clientMessageId =
    body && "clientMessageId" in body ? body.clientMessageId : null;
  const replyToMessageId = body && "replyToMessageId" in body
    ? body.replyToMessageId
    : null;
  const storyReplyToId = body && "storyReplyToId" in body
    ? body.storyReplyToId
    : null;
  const requestedKind = body?.messageKind;
  if (requestedKind !== undefined && requestedKind !== "text" && requestedKind !== "sticker" && requestedKind !== "location" && requestedKind !== "view_once" && requestedKind !== "contact") {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "That message type is not supported." },
      { status: 400 },
    );
  }
  const messageKind: MessageKind = requestedKind === "sticker" || requestedKind === "location" || requestedKind === "view_once" || requestedKind === "contact"
    ? requestedKind
    : "text";
  const attachmentInput = body?.attachment;
  const attachment = typeof attachmentInput === "object" && attachmentInput !== null && !Array.isArray(attachmentInput)
    ? attachmentInput as Record<string, unknown>
    : null;
  const attachmentPath = typeof attachment?.path === "string" ? attachment.path : "";
  const attachmentName = typeof attachment?.name === "string"
    ? attachment.name.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[\\/]/g, "").trim()
    : "";
  const attachmentType = typeof attachment?.mimeType === "string" ? attachment.mimeType : "";
  const attachmentSize = typeof attachment?.size === "number" ? attachment.size : 0;
  const hasAttachment = attachment !== null;
  const pathParts = attachmentPath.split("/");
  const validAttachment = hasAttachment &&
    pathParts.length === 3 &&
    pathParts[0] === conversationId &&
    pathParts[1] === auth.context.user.id &&
    isUuid(pathParts[2]) &&
    attachmentName.length >= 1 && attachmentName.length <= 200 &&
    attachmentType.length >= 1 && attachmentType.length <= 127 &&
    Number.isInteger(attachmentSize) && attachmentSize >= 1 && attachmentSize <= 10 * 1024 * 1024;
  const viewOnceMedia = /^image\/(jpeg|png|webp|gif|avif)$|^video\/(mp4|webm)$/.test(attachmentType);
  const metadataInput = body?.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
    ? body.metadata as Record<string, unknown>
    : {};
  let metadata: Json = {};
  if (messageKind === "sticker") {
    if (hasAttachment) {
      if (!validAttachment || !/^image\/(jpeg|png|webp|gif)$|^video\/(mp4|webm)$/.test(attachmentType)) {
        return NextResponse.json({ error: "INVALID_INPUT", message: "Choose an image or a short video sticker." }, { status: 400 });
      }
      metadata = { stickerMedia: true };
    } else if (typeof metadataInput.emoji !== "string" && typeof metadataInput.customEmojiId !== "string") {
      return NextResponse.json({ error: "INVALID_INPUT", message: "Choose one sticker to send." }, { status: 400 });
    } else if (typeof metadataInput.customEmojiId === "string") {
      if (!isUuid(metadataInput.customEmojiId)) {
        return NextResponse.json({ error: "INVALID_INPUT", message: "That sticker is unavailable." }, { status: 400 });
      }
      const { data: customEmoji, error: customEmojiError } = await auth.context.supabase
        .from("custom_emojis")
        .select("id")
        .eq("id", metadataInput.customEmojiId)
        .maybeSingle();
      if (customEmojiError || !customEmoji) {
        return NextResponse.json({ error: "INVALID_INPUT", message: "That sticker is unavailable." }, { status: 400 });
      }
      metadata = { customEmojiId: customEmoji.id };
    } else if (typeof metadataInput.emoji === "string" && Array.from(metadataInput.emoji).length <= 16 && !/\s/u.test(metadataInput.emoji)) {
      metadata = { emoji: metadataInput.emoji };
    } else {
      return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a valid sticker." }, { status: 400 });
    }
  } else if (messageKind === "location") {
    const latitude = metadataInput.latitude;
    const longitude = metadataInput.longitude;
    if (hasAttachment || typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return NextResponse.json({ error: "INVALID_INPUT", message: "That shared location is invalid." }, { status: 400 });
    }
    metadata = { latitude, longitude };
  } else if (messageKind === "contact") {
    const contactId = typeof metadataInput.contactId === "string" ? metadataInput.contactId : "";
    if (hasAttachment || text) {
      return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a contact to share." }, { status: 400 });
    }
    if (contactId) {
      if (!isUuid(contactId) || contactId === auth.context.user.id) {
        return NextResponse.json({ error: "INVALID_INPUT", message: "Choose a contact to share." }, { status: 400 });
      }
      const { data: contact, error: contactError } = await auth.context.supabase.from("contacts")
        .select("user_a_id,user_b_id")
        .eq("user_a_id", auth.context.user.id < contactId ? auth.context.user.id : contactId)
        .eq("user_b_id", auth.context.user.id < contactId ? contactId : auth.context.user.id)
        .maybeSingle();
      if (contactError || !contact) return NextResponse.json({ error: "INVALID_CONTACT", message: "Only accepted contacts can be shared." }, { status: 400 });
      const { data: profile, error: profileError } = await auth.context.supabase.from("profiles")
        .select("display_name,chatter_tag").eq("id", contactId).maybeSingle();
      if (profileError || !profile) return NextResponse.json({ error: "INVALID_CONTACT", message: "That contact is unavailable." }, { status: 400 });
      metadata = { contactId, contactName: profile.display_name, contactTag: profile.chatter_tag };
    } else {
      const contactName = typeof metadataInput.contactName === "string"
        ? metadataInput.contactName.replace(/[\u0000-\u001f\u007f]/g, "").trim()
        : "";
      const phoneNumber = typeof metadataInput.phoneNumber === "string" ? metadataInput.phoneNumber.trim() : "";
      if (!contactName || contactName.length > 120 || phoneNumber.length < 5 || phoneNumber.length > 40 || !/^[+\d(). -]+$/.test(phoneNumber)) {
        return NextResponse.json({ error: "INVALID_INPUT", message: "Enter a contact name and a valid phone number." }, { status: 400 });
      }
      metadata = { contactName, phoneNumber };
    }
  }
  if (
    ((!text && !validAttachment) && messageKind !== "location" && messageKind !== "sticker" && messageKind !== "contact") ||
    text.length > 4000 ||
    (hasAttachment && !validAttachment) ||
    (messageKind === "view_once" && hasAttachment && !viewOnceMedia) ||
    ((messageKind === "sticker" || messageKind === "location" || messageKind === "contact") && text.length > 0) ||
    !isUuid(clientMessageId) ||
    (replyToMessageId !== null && !isUuid(replyToMessageId)) ||
    (storyReplyToId !== null && !isUuid(storyReplyToId))
  ) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Check the message text and reply target." },
      { status: 400 },
    );
  }

  if (validAttachment) {
    let storageClient = auth.context.supabase;
    const bucket = messageKind === "view_once" ? "view-once-uploads" : "chat-uploads";
    if (messageKind === "view_once") {
      try {
        storageClient = createSupabaseAdminClient();
      } catch {
        return databaseErrorResponse("View-once media is not configured on this server.");
      }
    }
    const { data: uploadedObjects, error: uploadedObjectsError } = await storageClient.storage
      .from(bucket)
      .list(`${conversationId}/${auth.context.user.id}`, {
        limit: 1,
        search: pathParts[2],
      });
    if (uploadedObjectsError || !uploadedObjects.some((file) => file.name === pathParts[2])) {
      return NextResponse.json(
        { error: "ATTACHMENT_NOT_FOUND", message: "Upload the attachment and try again." },
        { status: 400 },
      );
    }
  }

  if (replyToMessageId) {
    const { data: replyTarget, error: replyTargetError } = await auth.context.supabase
      .from("messages")
      .select("id")
      .eq("conversation_id", conversationId)
      .eq("id", replyToMessageId)
      .is("deleted_at", null)
      .maybeSingle();
    if (replyTargetError) return databaseErrorResponse("We could not verify the reply target.");
    if (!replyTarget) {
      return NextResponse.json(
        { error: "INVALID_REPLY_TARGET", message: "That message is no longer available to reply to." },
        { status: 400 },
      );
    }
  }

  if (storyReplyToId) {
    const { data: story, error: storyError } = await auth.context.supabase
      .from("user_stories")
      .select("id,user_id,expires_at")
      .eq("id", storyReplyToId)
      .maybeSingle();
    if (storyError) return databaseErrorResponse("We could not verify the status reply target.");
    if (!story || story.user_id === auth.context.user.id || Date.parse(story.expires_at) <= Date.now()) {
      return NextResponse.json(
        { error: "INVALID_STORY_REPLY", message: "That status is no longer available to reply to." },
        { status: 400 },
      );
    }
    const [{ data: directConversation, error: conversationError }, { data: authorMembership, error: membershipError }] = await Promise.all([
      auth.context.supabase
        .from("conversations")
        .select("id")
        .eq("id", conversationId)
        .eq("type", "direct")
        .maybeSingle(),
      auth.context.supabase
        .from("conversation_members")
        .select("user_id")
        .eq("conversation_id", conversationId)
        .eq("user_id", story.user_id)
        .is("left_at", null)
        .maybeSingle(),
    ]);
    if (conversationError || membershipError) {
      return databaseErrorResponse("We could not verify the status reply conversation.");
    }
    if (!directConversation || !authorMembership) {
      return NextResponse.json(
        { error: "INVALID_STORY_REPLY", message: "Reply to a status in its author's direct chat." },
        { status: 400 },
      );
    }
  }

  if (messageKind === "view_once") {
    if ((hasAttachment && !viewOnceMedia) || (!text && !validAttachment)) {
      return NextResponse.json(
        { error: "INVALID_INPUT", message: "View-once messages can include text, images, or videos." },
        { status: 400 },
      );
    }
    const { data: messageId, error: createError } = await auth.context.supabase.rpc("create_view_once_message", {
      target_conversation_id: conversationId,
      requested_client_message_id: clientMessageId,
      requested_body: text,
      requested_attachment_path: validAttachment ? attachmentPath : null,
      requested_attachment_name: validAttachment ? attachmentName : null,
      requested_attachment_mime_type: validAttachment ? attachmentType : null,
      requested_attachment_size: validAttachment ? attachmentSize : null,
      requested_reply_to_message_id: replyToMessageId,
      requested_story_reply_to_id: storyReplyToId,
    });
    if (createError || !messageId) {
      return databaseErrorResponse("That view-once message could not be sent.");
    }
    const { data: created, error: readError } = await auth.context.supabase
      .from("messages")
      .select(messageFields)
      .eq("id", messageId)
      .single();
    if (readError || !created) return databaseErrorResponse("The view-once message was sent but could not be refreshed.");
    return NextResponse.json({ message: { ...created, attachment_url: null, event: null, view_once_opened: false } }, { status: 201 });
  }

  const { data, error } = await auth.context.supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: auth.context.user.id,
      client_message_id: clientMessageId,
      body: text || (messageKind === "sticker" ? "Sticker" : messageKind === "location" ? "Shared a location" : messageKind === "contact" ? "Shared a contact" : "Shared a file"),
      reply_to_message_id: replyToMessageId,
      story_reply_to_id: storyReplyToId,
      attachment_path: validAttachment ? attachmentPath : null,
      attachment_name: validAttachment ? attachmentName : null,
      attachment_mime_type: validAttachment ? attachmentType : null,
      attachment_size: validAttachment ? attachmentSize : null,
      message_kind: messageKind,
      metadata,
    })
    .select(messageFields)
    .single();

  if (error?.code === "23505") {
    const { data: existing, error: lookupError } = await auth.context.supabase
      .from("messages")
      .select(messageFields)
      .eq("conversation_id", conversationId)
      .eq("sender_id", auth.context.user.id)
      .eq("client_message_id", clientMessageId)
      .maybeSingle();
    if (lookupError) return databaseErrorResponse();
    if (existing) {
      return NextResponse.json({
        message: {
          ...existing,
          attachment_url: await withAttachmentUrl(auth.context.supabase, existing),
          event: null,
        },
      });
    }
  }
  if (error) {
    return NextResponse.json(
      { error: "MESSAGE_NOT_SENT", message: "That message could not be sent." },
      { status: 403 },
    );
  }
  return NextResponse.json({
    message: {
      ...data,
      attachment_url: await withAttachmentUrl(auth.context.supabase, data),
      event: null,
      view_once_opened: false,
    },
  }, { status: 201 });
}
