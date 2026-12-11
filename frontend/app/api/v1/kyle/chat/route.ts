import { getKyleProvider, KyleProviderError } from "@/lib/kyle/provider";
import type { KyleAttachmentInput } from "@/lib/kyle/contracts";
import { kyleDatabaseError } from "@/lib/kyle/http";
import { searchKyleSources, type KyleSearchMode } from "@/lib/kyle/source-search";
import { getAuthenticatedContext, isUuid, readJsonBody } from "@/lib/supabase/request";

export const maxDuration = 60;

const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const MAX_ATTACHMENT_BYTES = 3_500_000;
const ALLOWED_AUDIO_TYPES = new Set([
  "audio/aac", "audio/flac", "audio/mp4", "audio/mpeg", "audio/mp3", "audio/ogg", "audio/opus", "audio/wav", "audio/webm",
]);
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp", "application/pdf",
  "audio/aac", "audio/flac", "audio/mp4", "audio/mpeg", "audio/mp3", "audio/ogg", "audio/opus", "audio/wav", "audio/webm",
]);

async function readAudioRequest(request: Request) {
  const rawMimeType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!ALLOWED_AUDIO_TYPES.has(rawMimeType)) return { error: Response.json({ message: "This recording format is not supported. Please try another browser." }, { status: 415 }) };
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES) return { error: Response.json({ message: "That voice note is too large. Record a shorter note and try again." }, { status: 413 }) };
  const reader = request.body?.getReader();
  if (!reader) return { error: Response.json({ message: "We could not read that voice note. Please record it again." }, { status: 400 }) };

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_AUDIO_BYTES) {
        await reader.cancel();
        return { error: Response.json({ message: "That voice note is too large. Record a shorter note and try again." }, { status: 413 }) };
      }
      chunks.push(value);
    }
  } catch {
    return { error: Response.json({ message: "We could not read that voice note. Please record it again." }, { status: 400 }) };
  } finally {
    reader.releaseLock();
  }
  if (!totalBytes) return { error: Response.json({ message: "That voice note was empty. Please record it again." }, { status: 400 }) };
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return { audio: { bytes, mimeType: rawMimeType } };
}

function sseResponse(run: (emit: (event: string, data: unknown) => void, signal: AbortSignal) => Promise<void>) {
  const encoder = new TextEncoder();
  const abortController = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: string, data: unknown) => {
        try { controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { /* the client may have disconnected */ }
      };
      void run(emit, abortController.signal).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Kyle could not answer right now. Please try again.";
        emit("error", { message });
      }).finally(() => {
        try { controller.close(); } catch { /* already closed after a disconnect */ }
      });
    },
    cancel() { abortController.abort(); },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}

export async function POST(request: Request) {
  const { context, response } = await getAuthenticatedContext();
  if (response) return response;

  const isAudio = request.headers.get("content-type")?.toLowerCase().startsWith("audio/") ?? false;
  let message = "";
  let audio: { bytes: Uint8Array; mimeType: string } | null = null;
  let attachments: KyleAttachmentInput[] = [];
  let audioMode: "transcribe" | "analyze" = "transcribe";
  let conversationValue: unknown;
  let replyValue: unknown;
  let searchModeValue: unknown;

  if (isAudio) {
    const result = await readAudioRequest(request);
    if (result.error) return result.error;
    audio = result.audio;
    audioMode = request.headers.get("x-kyle-audio-mode") === "analyze" ? "analyze" : "transcribe";
    if (audioMode === "analyze") {
      message = "Describe this audio clip. Identify recognizable music, speech, sound effects, or a meme only when there are clear cues; explain uncertainty instead of guessing.";
      attachments = [{ bytes: audio.bytes, mimeType: audio.mimeType }];
    }
    conversationValue = request.headers.get("x-kyle-conversation-id") || null;
    replyValue = request.headers.get("x-kyle-reply-id") || null;
    searchModeValue = request.headers.get("x-kyle-search-mode") || null;
  } else if (request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    let form: FormData;
    try { form = await request.formData(); } catch { return Response.json({ message: "We could not read that attachment. Please choose it again." }, { status: 400 }); }
    const file = form.get("file");
    const rawMessage = form.get("message");
    const typedMessage = typeof rawMessage === "string" ? rawMessage.trim() : "";
    if (!(file instanceof File) || file.size < 1) return Response.json({ message: "Choose a photo, PDF, or audio clip to attach." }, { status: 400 });
    if (!ALLOWED_ATTACHMENT_TYPES.has(file.type)) return Response.json({ message: "Kyle supports JPG, PNG, WebP, PDF, and common audio formats." }, { status: 415 });
    if (file.size > MAX_ATTACHMENT_BYTES) return Response.json({ message: "Attachments must be 3.5 MB or smaller. Compress the file and try again." }, { status: 413 });
    const type = file.type;
    const category = type === "application/pdf" ? "PDF document" : type.startsWith("audio/") ? "Audio clip" : "Image";
    message = `[${category} attached: ${file.name.slice(0, 120)}]\n${typedMessage || (type.startsWith("audio/") ? "Describe this audio and identify any recognizable music or sounds. Be clear when unsure." : type === "application/pdf" ? "Analyze this document and summarize its main points." : "Analyze this image and describe what is important." )}`;
    attachments = [{ bytes: new Uint8Array(await file.arrayBuffer()), mimeType: type, name: file.name.slice(0, 120) }];
    conversationValue = form.get("conversationId");
    replyValue = form.get("replyToMessageId");
    searchModeValue = form.get("searchMode");
  } else {
    const body = await readJsonBody(request, 32_768) as Record<string, unknown> | null;
    if (!body) return Response.json({ message: "That message was too large or invalid." }, { status: 400 });
    message = typeof body.message === "string" ? body.message.trim() : "";
    conversationValue = body.conversationId;
    replyValue = body.replyToMessageId;
    searchModeValue = body.searchMode;
    if (!message || message.length > 6000) return Response.json({ message: "Write a message of 1 to 6,000 characters." }, { status: 400 });
  }

  const conversationId = conversationValue === undefined || conversationValue === null || conversationValue === "" ? null : conversationValue;
  const replyToMessageId = replyValue === undefined || replyValue === null || replyValue === "" ? null : replyValue;
  const searchMode = searchModeValue === "web" || searchModeValue === "books" ? searchModeValue as KyleSearchMode : null;
  if (conversationId !== null && !isUuid(conversationId)) return Response.json({ message: "That Kyle conversation could not be found." }, { status: 404 });
  if (replyToMessageId !== null && (!isUuid(replyToMessageId) || !conversationId)) return Response.json({ message: "Open a saved Kyle conversation before replying to a message." }, { status: 400 });

  const { data: preferences, error: preferenceError } = await context.supabase
    .from("kyle_preferences")
    .select("ai_data_consent_at,memory_enabled,memory_notes")
    .eq("user_id", context.user.id)
    .maybeSingle();
  if (preferenceError) return kyleDatabaseError(preferenceError);
  if (!preferences?.ai_data_consent_at) return Response.json({ error: "AI_CONSENT_REQUIRED", message: "Review and accept Kyle's AI privacy note before starting a conversation." }, { status: 428 });

  let provider;
  try { provider = getKyleProvider(); } catch (error) {
    if (error instanceof KyleProviderError) return Response.json({ error: "KYLE_PROVIDER_ERROR", message: error.message }, { status: error.status });
    return Response.json({ error: "KYLE_PROVIDER_ERROR", message: "Kyle is not configured yet." }, { status: 503 });
  }

  let history: Array<{ role: "user" | "assistant"; content: string }> = [];
  let replyToContent: string | undefined;
  if (conversationId) {
    const { data: conversation, error: conversationError } = await context.supabase
      .from("kyle_conversations").select("id").eq("id", conversationId).eq("user_id", context.user.id).maybeSingle();
    if (conversationError) return kyleDatabaseError(conversationError);
    if (!conversation) return Response.json({ message: "That Kyle conversation could not be found." }, { status: 404 });

    const { data: previousMessages, error: historyError } = await context.supabase
      .from("kyle_messages").select("role,content,created_at").eq("conversation_id", conversationId).eq("user_id", context.user.id)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(12);
    if (historyError) return kyleDatabaseError(historyError);
    history = (previousMessages ?? []).reverse().map((item) => ({ role: item.role, content: item.content }));

    if (replyToMessageId) {
      const { data: replyMessage, error: replyError } = await context.supabase
        .from("kyle_messages").select("id,role,content").eq("id", replyToMessageId).eq("conversation_id", conversationId).eq("user_id", context.user.id).maybeSingle();
      if (replyError) return kyleDatabaseError(replyError);
      if (!replyMessage || replyMessage.role !== "assistant") return Response.json({ message: "That Kyle message is no longer available to reply to." }, { status: 404 });
      replyToContent = replyMessage.content;
    }
  }

  const { data: allowed, error: quotaError } = await context.supabase.rpc("consume_kyle_daily_request");
  if (quotaError) return kyleDatabaseError(quotaError);
  if (!allowed) return Response.json({ error: "DAILY_LIMIT_REACHED", message: "You've reached Kyle's current limit of 40 messages today. Try again tomorrow." }, { status: 429 });

  return sseResponse(async (emit, signal) => {
    let userMessage = message;
    if (audio && audioMode === "transcribe") {
      emit("status", { message: "Transcribing your voice note…" });
      userMessage = await provider.transcribeAudio(audio);
      emit("transcript", { message: userMessage });
    }

    let sourceContext = "";
    if (searchMode) {
      emit("status", { message: searchMode === "books" ? "Looking through Archive.org and Open Library…" : "Searching Google and public references…" });
      const result = await searchKyleSources(userMessage, searchMode);
      sourceContext = result.context;
      if (result.notice) emit("status", { message: result.notice });
    }

    emit("status", { message: "Kyle is putting the answer together…" });
    let answer = "";
    for await (const part of provider.streamReply({
      history,
      message: userMessage,
      attachments,
      memoryNotes: preferences.memory_enabled ? preferences.memory_notes : undefined,
      replyToContent,
      sourceContext,
      signal,
      timeoutMs: audio ? 36_000 : 45_000,
    })) {
      if (signal.aborted) return;
      answer += part;
      emit("delta", { text: part });
    }

    const activeConversationId = conversationId;
    let savedConversationId = activeConversationId;
    let title = "";
    if (!savedConversationId) {
      title = userMessage.replace(/\s+/g, " ").slice(0, 70) || "New conversation";
      const { data: conversation, error } = await context.supabase.from("kyle_conversations")
        .insert({ user_id: context.user.id, title }).select("id,title,created_at,updated_at").single();
      if (error) {
        console.error("Could not save Kyle conversation", error);
        emit("error", { message: "Kyle answered, but Chatterbox could not save this conversation. Please try again." });
        return;
      }
      savedConversationId = conversation.id;
      title = conversation.title;
    }

    const userCreatedAt = new Date().toISOString();
    const assistantCreatedAt = new Date(Date.now() + 1).toISOString();
    const userRow = {
      conversation_id: savedConversationId,
      user_id: context.user.id,
      role: "user" as const,
      content: userMessage,
      created_at: userCreatedAt,
      ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
    };
    const { data: savedMessages, error: saveError } = await context.supabase.from("kyle_messages")
      .insert([
        userRow,
        { conversation_id: savedConversationId, user_id: context.user.id, role: "assistant" as const, content: answer, created_at: assistantCreatedAt },
      ]).select("id,conversation_id,user_id,role,content,created_at,reply_to_message_id");
    if (saveError) {
      console.error("Could not save Kyle messages", saveError);
      emit("error", { message: "Kyle answered, but Chatterbox could not save the chat. Apply the Kyle reply migration, then try again." });
      return;
    }

    const { error: updateError } = await context.supabase.from("kyle_conversations")
      .update({ updated_at: assistantCreatedAt }).eq("id", savedConversationId).eq("user_id", context.user.id);
    if (updateError) {
      console.error("Could not update Kyle conversation time", updateError);
      emit("error", { message: "Kyle replied, but Chatterbox could not update the conversation. Refresh to see the saved reply." });
      return;
    }

    emit("done", { conversationId: savedConversationId, title: title || undefined, messages: savedMessages ?? [] });
  });
}
