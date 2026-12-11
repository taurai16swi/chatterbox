"use client";

import { Children, isValidElement, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import { ChatIcon } from "./chat-icon";

type Conversation = { id: string; title: string; created_at: string; updated_at: string };
type Message = { id: string; role: "user" | "assistant"; content: string; created_at: string; reply_to_message_id?: string | null };
type Preferences = { aiConsent: boolean; memoryEnabled: boolean; memoryNotes: string };
type SearchMode = "web" | "books" | null;

function KyleDiagram({ source }: { source: string }) {
  const direction = source.match(/^\s*(?:flowchart|graph)\s+(LR|RL|TD|TB)/im)?.[1] ?? "LR";
  const flows = source.split("\n").flatMap((line) => {
    const trimmed = line.trim();
    if (!trimmed || /^(?:flowchart|graph|direction|classDef|class|style|%%)/i.test(trimmed) || !/-->|==>|-.->|---/.test(trimmed)) return [];
    const nodes = trimmed.split(/\s*(?:--[^>]*-->|-->|==>|-\.->|---)\s*/g)
      .map((part) => part.replace(/\|[^|]*\|/g, "").trim())
      .filter(Boolean)
      .map((part) => {
        const match = part.match(/^[\w.-]+\s*(?:\[(.*)\]|\(\((.*)\)\)|\((.*)\)|\{(.*)\})$/);
        return (match?.slice(1).find((value) => value !== undefined) ?? part).replace(/^['"]|['"]$/g, "");
      });
    return nodes.length > 1 ? [nodes] : [];
  });
  if (!flows.length) return <pre className="kyle-code-fallback"><code>{source}</code></pre>;
  return <div className="kyle-diagram" data-direction={direction} role="img" aria-label="Kyle generated concept diagram">
    {flows.map((flow, row) => <div className="kyle-flow-row" key={row}>{flow.map((node, index) => <span className="kyle-flow-part" key={`${row}-${index}`}>
      {index > 0 && <span className="kyle-flow-arrow" aria-hidden="true">{["TD", "TB"].includes(direction) ? "↓" : "→"}</span>}
      <span className="kyle-flow-node">{node}</span>
    </span>)}</div>)}
  </div>;
}

function KyleContent({ content }: { content: string }) {
  return <ReactMarkdown
    remarkPlugins={[remarkMath]}
    rehypePlugins={[rehypeKatex]}
    components={{
      a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
      code: ({ children, className, ...props }) => {
        if (className?.includes("language-mermaid")) return <KyleDiagram source={String(children).replace(/\n$/, "")} />;
        return <code className={className} {...props}>{children}</code>;
      },
      pre: ({ children }) => {
        const child = Children.count(children) === 1 ? Children.only(children) : null;
        if (isValidElement<{ className?: string; children?: ReactNode }>(child) && child.props.className?.includes("language-mermaid")) return child;
        return <pre>{children}</pre>;
      },
    }}
  >{content}</ReactMarkdown>;
}

async function consumeSse(response: Response, onEvent: (event: string, payload: Record<string, unknown>) => void) {
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { message?: string };
    throw new Error(payload.message || "Kyle could not complete that request.");
  }
  if (!response.body) throw new Error("Kyle could not start the reply stream. Try again.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const dispatch = (frame: string) => {
    let event = "message";
    const data: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return;
    try {
      const payload = JSON.parse(data.join("\n")) as Record<string, unknown>;
      if (event === "error") throw new Error(typeof payload.message === "string" ? payload.message : "Kyle could not complete that request.");
      onEvent(event, payload);
    } catch (error) {
      if (error instanceof Error && !(error instanceof SyntaxError)) throw error;
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      dispatch(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
    }
  }
  if (buffer.trim()) dispatch(buffer);
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as T & { message?: string };
  if (!response.ok) throw new Error(payload.message || "Kyle could not complete that request.");
  return payload;
}

export function KyleHub() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [preferences, setPreferences] = useState<Preferences>({ aiConsent: false, memoryEnabled: false, memoryNotes: "" });
  const [consentChecked, setConsentChecked] = useState(false);
  const [memoryChecked, setMemoryChecked] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState("");
  const [draft, setDraft] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [replyTarget, setReplyTarget] = useState<Message | null>(null);
  const [searchMode, setSearchMode] = useState<SearchMode>(null);
  const [audioMode, setAudioMode] = useState<"transcribe" | "analyze">("transcribe");
  const [streamStatus, setStreamStatus] = useState("");
  const [busy, setBusy] = useState(true);
  const [sending, setSending] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [error, setError] = useState("");
  const [privacyExpanded, setPrivacyExpanded] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const refreshConversations = useCallback(async () => {
    const result = await readJson<{ conversations: Conversation[] }>(await fetch("/api/v1/kyle/conversations", { cache: "no-store" }));
    setConversations(result.conversations);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setBusy(true);
      try {
        const [prefsResponse, conversationsResponse] = await Promise.all([
          fetch("/api/v1/kyle/preferences", { cache: "no-store" }),
          fetch("/api/v1/kyle/conversations", { cache: "no-store" }),
        ]);
        const [prefs, conversationList] = await Promise.all([
          readJson<Preferences>(prefsResponse),
          readJson<{ conversations: Conversation[] }>(conversationsResponse),
        ]);
        if (!mounted) return;
        setPreferences(prefs);
        setMemoryChecked(prefs.memoryEnabled);
        setMemoryDraft(prefs.memoryNotes);
        setConversations(conversationList.conversations);
        setError("");
      } catch (loadError) {
        if (mounted) setError(loadError instanceof Error ? loadError.message : "Kyle could not load.");
      } finally {
        if (mounted) setBusy(false);
      }
    }
    void load();
    return () => { mounted = false; };
  }, []);

  useEffect(() => () => {
    if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: sending ? "smooth" : "auto", block: "end" });
  }, [messages, sending]);

  const openConversation = useCallback(async (conversationId: string) => {
    setError("");
    setReplyTarget(null);
    setBusy(true);
    try {
      const result = await readJson<{ conversation: Conversation; messages: Message[] }>(
        await fetch(`/api/v1/kyle/conversations/${conversationId}`, { cache: "no-store" }),
      );
      setActiveId(result.conversation.id);
      setMessages(result.messages);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : "Could not open this conversation.");
    } finally {
      setBusy(false);
    }
  }, []);

  async function saveConsent() {
    setSavingPreferences(true);
    setError("");
    try {
      const prefs = await readJson<Preferences>(await fetch("/api/v1/kyle/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ aiConsent: true }),
      }));
      setPreferences(prefs);
      setConsentChecked(false);
      setPrivacyExpanded(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save your privacy choice.");
    } finally {
      setSavingPreferences(false);
    }
  }

  async function saveMemory() {
    setSavingPreferences(true);
    setError("");
    try {
      const prefs = await readJson<Preferences>(await fetch("/api/v1/kyle/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ memoryEnabled: memoryChecked, memoryNotes: memoryDraft }),
      }));
      setPreferences(prefs);
      setMemoryDraft(prefs.memoryNotes);
      setPrivacyExpanded(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save Kyle's memory settings.");
    } finally {
      setSavingPreferences(false);
    }
  }

  async function revokeConsent() {
    setSavingPreferences(true);
    setError("");
    try {
      const prefs = await readJson<Preferences>(await fetch("/api/v1/kyle/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ aiConsent: false }),
      }));
      setPreferences(prefs);
      setMemoryChecked(false);
      setMemoryDraft("");
      setPrivacyExpanded(true);
      setMessages([]);
      setActiveId(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update your privacy choice.");
    } finally {
      setSavingPreferences(false);
    }
  }

  async function streamChat(url: string, init: RequestInit, submittedContent: string) {
    const userTempId = `pending-user-${Date.now()}`;
    const assistantTempId = `pending-kyle-${Date.now()}`;
    const quoted = replyTarget;
    let streamedAnswer = "";
    let completed = false;
    setSending(true);
    setError("");
    setStreamStatus("Connecting to Kyle…");
    setMessages((current) => [...current,
      { id: userTempId, role: "user", content: submittedContent || "Voice note", created_at: new Date().toISOString(), reply_to_message_id: quoted?.id ?? null },
      { id: assistantTempId, role: "assistant", content: "", created_at: new Date().toISOString() },
    ]);
    try {
      const response = await fetch(url, init);
      await consumeSse(response, (event, payload) => {
        if (event === "status" && typeof payload.message === "string") setStreamStatus(payload.message);
        if (event === "transcript" && typeof payload.message === "string") {
          setMessages((current) => current.map((item) => item.id === userTempId ? { ...item, content: payload.message as string } : item));
        }
        if (event === "delta" && typeof payload.text === "string") {
          streamedAnswer += payload.text;
          setMessages((current) => current.map((item) => item.id === assistantTempId ? { ...item, content: streamedAnswer } : item));
        }
        if (event === "done") {
          const saved = Array.isArray(payload.messages) ? payload.messages as Message[] : [];
          setActiveId(typeof payload.conversationId === "string" ? payload.conversationId : activeId);
          setMessages((current) => [
            ...current.filter((item) => item.id !== userTempId && item.id !== assistantTempId),
            ...(saved.length ? saved : [
              { id: userTempId, role: "user" as const, content: submittedContent, created_at: new Date().toISOString(), reply_to_message_id: quoted?.id ?? null },
              { id: assistantTempId, role: "assistant" as const, content: streamedAnswer, created_at: new Date().toISOString() },
            ]),
          ]);
          completed = true;
        }
      });
      if (!completed) throw new Error("Kyle's reply ended before it was saved. Please try again.");
      setDraft("");
      setSelectedFile(null);
      await refreshConversations();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Kyle could not reply right now.");
      setMessages((current) => {
        const withoutPending = current.filter((item) => item.id !== userTempId && item.id !== assistantTempId);
        return streamedAnswer ? [...withoutPending,
          { id: userTempId, role: "user", content: submittedContent || "Voice note", created_at: new Date().toISOString(), reply_to_message_id: quoted?.id ?? null },
          { id: assistantTempId, role: "assistant", content: streamedAnswer, created_at: new Date().toISOString() },
        ] : withoutPending;
      });
    } finally {
      setSending(false);
      setStreamStatus("");
      setReplyTarget(null);
      setSearchMode(null);
    }
  }

  async function sendPrompt(value = draft) {
    const content = value.trim();
    if ((!content && !selectedFile) || sending || !preferences.aiConsent) return;
    const currentSearchMode = searchMode;
    if (selectedFile) {
      const category = selectedFile.type === "application/pdf" ? "PDF document" : selectedFile.type.startsWith("audio/") ? "Audio clip" : "Image";
      const submittedContent = `[${category} attached: ${selectedFile.name}]\n${content || (selectedFile.type === "application/pdf" ? "Analyze this document and summarize its main points." : selectedFile.type.startsWith("audio/") ? "Describe this audio and identify recognizable music or sounds. Be clear when unsure." : "Analyze this image and describe what is important.")}`;
      const form = new FormData();
      form.set("file", selectedFile);
      form.set("message", content);
      form.set("conversationId", activeId ?? "");
      form.set("replyToMessageId", replyTarget?.id ?? "");
      form.set("searchMode", currentSearchMode ?? "");
      await streamChat("/api/v1/kyle/chat", { method: "POST", body: form }, submittedContent);
      return;
    }
    if (!content) return;
    await streamChat("/api/v1/kyle/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId: activeId, message: content, replyToMessageId: replyTarget?.id ?? null, searchMode: currentSearchMode }),
    }, content);
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendPrompt();
  }

  async function sendVoiceNote(blob: Blob) {
    if (!preferences.aiConsent || sending || !blob.size) return;
    await streamChat("/api/v1/kyle/chat", {
      method: "POST",
      headers: {
        "content-type": blob.type.split(";")[0] || "audio/webm",
        "x-kyle-conversation-id": activeId ?? "",
        "x-kyle-reply-id": replyTarget?.id ?? "",
        "x-kyle-search-mode": searchMode ?? "",
        "x-kyle-audio-mode": audioMode,
      },
      body: blob,
    }, audioMode === "analyze" ? "[Audio clip: sound analysis requested]" : "Voice note");
  }

  function stopVoiceRecording() {
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (mediaRecorderRef.current?.state === "recording") mediaRecorderRef.current.stop();
  }

  async function startVoiceRecording() {
    if (recording) {
      stopVoiceRecording();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice notes are not supported by this browser. Try a recent version of Chrome, Edge, or Safari.");
      return;
    }
    if (draft.trim() || selectedFile) {
      setError("Send or clear your typed message before recording a voice note.");
      return;
    }

    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      const recordingType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, recordingType ? { mimeType: recordingType } : undefined);
      mediaRecorderRef.current = recorder;
      voiceChunksRef.current = [];
      setRecordingSeconds(0);
      recorder.ondataavailable = (event) => {
        if (event.data.size) voiceChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        voiceStreamRef.current = null;
        setRecording(false);
        const blob = new Blob(voiceChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        voiceChunksRef.current = [];
        if (!blob.size) {
          setError("That voice note was empty. Try recording again.");
          return;
        }
        void sendVoiceNote(blob);
      };
      recorder.start();
      setRecording(true);
      voiceTimerRef.current = setInterval(() => {
        setRecordingSeconds((seconds) => {
          const nextSeconds = seconds + 1;
          if (nextSeconds >= 90) window.setTimeout(stopVoiceRecording, 0);
          return nextSeconds;
        });
      }, 1000);
    } catch {
      voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
      voiceStreamRef.current = null;
      setError("Allow microphone access to record a voice note, then try again.");
    }
  }

  async function deleteConversation(conversationId: string) {
    if (!window.confirm("Delete this Kyle conversation and its messages?")) return;
    setError("");
    try {
      await readJson<{ deleted: boolean }>(await fetch(`/api/v1/kyle/conversations/${conversationId}`, { method: "DELETE" }));
      setConversations((current) => current.filter((item) => item.id !== conversationId));
      if (activeId === conversationId) {
        setActiveId(null);
        setMessages([]);
      }
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete this conversation.");
    }
  }

  function startNewConversation() {
    setActiveId(null);
    setMessages([]);
    setDraft("");
    setSelectedFile(null);
    if (attachmentInputRef.current) attachmentInputRef.current.value = "";
    setError("");
    setReplyTarget(null);
    setSearchMode(null);
  }

  return (
    <section className="kyle-hub" aria-label="Kyle AI companion">
      <header className="kyle-header">
        <div className="kyle-brand">
          <span className="kyle-mark" aria-hidden="true"><ChatIcon name="sparkles" size={21} /></span>
          <div><p className="kyle-eyebrow">CHATTERBOX COMPANION</p><h1>Kyle</h1></div>
        </div>
        <div className="kyle-header-actions">
          <span className="kyle-status"><span /> Ready to learn with you</span>
          <button type="button" className="kyle-new-button" onClick={startNewConversation}><ChatIcon name="plus" size={17} /> New chat</button>
        </div>
      </header>

      <div className="kyle-layout">
        <aside className="kyle-sidebar">
          <div className="kyle-conversation-heading"><h2>Your conversations</h2><span>{conversations.length}</span></div>
          <button type="button" className={`kyle-history-item ${activeId === null ? "is-active" : ""}`} onClick={startNewConversation}>
            <span className="kyle-history-icon"><ChatIcon name="plus" size={16} /></span><span>New conversation</span>
          </button>
          <div className="kyle-history-list">
            {conversations.map((conversation) => (
              <div key={conversation.id} className={`kyle-history-row ${activeId === conversation.id ? "is-active" : ""}`}>
                <button type="button" className="kyle-history-item" onClick={() => void openConversation(conversation.id)} title={conversation.title}>
                  <span className="kyle-history-icon"><ChatIcon name="chats" size={16} /></span><span>{conversation.title}</span>
                </button>
                <button type="button" aria-label={`Delete ${conversation.title}`} title="Delete conversation" className="kyle-delete-button" onClick={() => void deleteConversation(conversation.id)}><ChatIcon name="close" size={15} /></button>
              </div>
            ))}
            {!busy && conversations.length === 0 && <p className="kyle-empty-history">Your saved conversations will show here.</p>}
          </div>

          <section className="kyle-privacy-card" aria-label="Kyle privacy settings">
            <button type="button" className="kyle-privacy-title" disabled={!preferences.aiConsent} aria-expanded={!preferences.aiConsent || privacyExpanded} onClick={() => setPrivacyExpanded((expanded) => !expanded)}>
              <ChatIcon name="settings" size={16} /><h2>Privacy & memory</h2><ChatIcon name="chevron" size={15} className={!preferences.aiConsent || privacyExpanded ? "is-open" : ""} />
            </button>
            {(!preferences.aiConsent || privacyExpanded) && <div className="kyle-privacy-content">
              {!preferences.aiConsent ? (
                <>
              <p>Kyle sends messages, attached images, PDFs, audio clips, and voice recordings to Google Gemini to answer, analyze, and transcribe. If you choose Search references or Find books, your query is also sent to public search services; returned excerpts go to Gemini so Kyle can answer with links. On Gemini&apos;s free tier, Google may use prompts to improve its products. Chatterbox saves the chat and transcript, but does not keep attachment files or voice recordings. Avoid sharing passwords or sensitive personal details.</p>
                <label className="kyle-check-row"><input type="checkbox" checked={consentChecked} onChange={(event) => setConsentChecked(event.target.checked)} /><span>I understand and want to use Kyle.</span></label>
                <button type="button" className="kyle-save-button" disabled={!consentChecked || savingPreferences} onClick={() => void saveConsent()}>{savingPreferences ? "Saving…" : "Enable Kyle"}</button>
                </>
              ) : (
                <>
                <p>Your chats are stored in Chatterbox. You can delete any conversation below. Voice audio and attachments are sent to Gemini for analysis; Chatterbox does not keep the files, only your message, transcript when requested, and Kyle&apos;s reply. Search terms are sent to public search services only when you choose a search action. Saved notes stay off unless you enable them.</p>
                <label className="kyle-check-row"><input type="checkbox" checked={memoryChecked} onChange={(event) => setMemoryChecked(event.target.checked)} /><span>Let Kyle use my saved notes</span></label>
                <textarea value={memoryDraft} onChange={(event) => setMemoryDraft(event.target.value)} maxLength={4000} disabled={!memoryChecked} placeholder="Optional: your study goals, interests, preferred explanation style…" aria-label="Kyle's saved notes" />
                <div className="kyle-memory-actions"><span>{memoryDraft.length}/4000</span><button type="button" className="kyle-save-button" disabled={savingPreferences} onClick={() => void saveMemory()}>{savingPreferences ? "Saving…" : "Save notes"}</button></div>
                <button type="button" className="kyle-revoke-button" disabled={savingPreferences} onClick={() => void revokeConsent()}>Turn off AI use and clear saved notes</button>
                </>
              )}
            </div>}
          </section>
        </aside>

        <main className="kyle-chat-panel">
          <div className="kyle-chat-topline"><div><span className="kyle-chat-avatar"><ChatIcon name="sparkles" size={20} /></span><span><strong>Kyle</strong><small>Your Chatterbox companion</small></span></div><span className="kyle-limit-label">40 messages per day</span></div>
          <div className="kyle-messages" aria-live="polite">
            {messages.length === 0 && (
              <div className="kyle-welcome">
                <span className="kyle-welcome-orb"><ChatIcon name="sparkles" size={30} /></span>
                <p className="kyle-eyebrow">YOUR COMPANION, IN CHATTERBOX</p>
                <h2>Hey, I’m Kyle.</h2>
                <p>Ask me to explain a topic, work through a math problem, plan a campus event, or help you think something through. I’ll be honest when I’m unsure.</p>
                <div className="kyle-suggestions">
                  <button type="button" disabled={!preferences.aiConsent || sending} onClick={() => void sendPrompt("Help me understand a tricky concept. Ask which topic I mean, then teach it with a simple analogy and one quick check question.")}>Explain a tricky concept</button>
                  <button type="button" disabled={!preferences.aiConsent || sending} onClick={() => void sendPrompt("Help me plan my week. Ask for the key deadlines, classes, commitments, and priorities you need, then help me make a realistic schedule.")}>Help me plan my week</button>
                  <button type="button" disabled={!preferences.aiConsent || sending} onClick={() => void sendPrompt("Let's solve a problem together. Ask me to share the problem, then guide me step by step and check that I understand the method.")}>Let&apos;s solve a problem</button>
                </div>
                <small>Ask Kyle, attach an image or PDF, record speech or sound, or search the live web and books.</small>
              </div>
            )}
            {messages.map((message) => (
              <article key={message.id} id={`kyle-message-${message.id}`} className={`kyle-message ${message.role === "user" ? "from-user" : "from-kyle"}`}>
                {message.role === "assistant" && <span className="kyle-message-avatar"><ChatIcon name="sparkles" size={14} /></span>}
                <div className="kyle-message-body">
                  <span className="kyle-message-name">{message.role === "user" ? "You" : "Kyle"}</span>
                  {message.role === "user" ? (
                    <>
                      {message.reply_to_message_id && (() => {
                        const quote = messages.find((item) => item.id === message.reply_to_message_id);
                        return quote ? <button type="button" className="kyle-replied-to" onClick={() => document.getElementById(`kyle-message-${quote.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}><strong>Replying to Kyle</strong><span>{quote.content.slice(0, 160)}</span></button> : null;
                      })()}
                      <p>{message.content}</p>
                    </>
                  ) : (
                    <div className={`kyle-prose ${message.id.startsWith("pending-") ? "kyle-streaming-prose" : ""}`}>{message.content ? message.id.startsWith("pending-") ? <p>{message.content}</p> : <KyleContent content={message.content} /> : <p className="kyle-thinking">{streamStatus || "Kyle is thinking…"}<span> ···</span></p>}</div>
                  )}
                  {message.role === "assistant" && message.content && !message.id.startsWith("pending-") && <button type="button" className="kyle-reply-button" onClick={() => { setReplyTarget(message); composerRef.current?.focus(); }}>Reply to this answer</button>}
                </div>
              </article>
            ))}
            {busy && messages.length === 0 && <p className="kyle-loading">Getting your space ready…</p>}
            <div ref={messagesEndRef} />
          </div>
          {error && <p role="alert" className="kyle-error">{error}</p>}
          <form className="kyle-composer" onSubmit={(event) => void sendMessage(event)}>
            {replyTarget && <div className="kyle-reply-preview"><span><strong>Replying to Kyle</strong>{replyTarget.content.slice(0, 120)}</span><button type="button" aria-label="Cancel reply" onClick={() => setReplyTarget(null)}><ChatIcon name="close" size={15} /></button></div>}
            <div className="kyle-search-actions">
              <button type="button" className={searchMode === "web" ? "is-active" : ""} disabled={!preferences.aiConsent || sending || recording} aria-pressed={searchMode === "web"} onClick={() => setSearchMode((mode) => mode === "web" ? null : "web")}>⌕ Search the web</button>
              <button type="button" className={searchMode === "books" ? "is-active" : ""} disabled={!preferences.aiConsent || sending || recording} aria-pressed={searchMode === "books"} onClick={() => setSearchMode((mode) => mode === "books" ? null : "books")}>▤ Find books</button>
              <button type="button" disabled={!preferences.aiConsent || sending || recording} onClick={() => attachmentInputRef.current?.click()}>＋ Attach image / PDF / audio</button>
              <button type="button" className={audioMode === "analyze" ? "is-active" : ""} disabled={!preferences.aiConsent || sending || recording} aria-pressed={audioMode === "analyze"} onClick={() => setAudioMode((mode) => mode === "analyze" ? "transcribe" : "analyze")}>{audioMode === "analyze" ? "♫ Analyze sound" : "♫ Transcribe voice"}</button>
            </div>
            <input ref={attachmentInputRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf,audio/*" className="hidden" onChange={(event) => { const file = event.currentTarget.files?.[0] ?? null; if (file && file.size > 3_500_000) { setError("Attachments must be 3.5 MB or smaller. Compress the file and try again."); event.currentTarget.value = ""; return; } setError(""); setSelectedFile(file); }} />
            {selectedFile && <div className="kyle-reply-preview"><span><strong>Attachment ready</strong>{selectedFile.name} · {(selectedFile.size / 1024 / 1024).toFixed(1)} MB</span><button type="button" aria-label="Remove attachment" onClick={() => { setSelectedFile(null); if (attachmentInputRef.current) attachmentInputRef.current.value = ""; }}><ChatIcon name="close" size={15} /></button></div>}
            <textarea ref={composerRef} value={draft} onChange={(event) => setDraft(event.target.value)} disabled={!preferences.aiConsent || busy || sending || recording} maxLength={6000} rows={1} placeholder={preferences.aiConsent ? "Message Kyle…" : "Review the privacy choice to start chatting"} aria-label="Message Kyle" onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
            <button type="button" className={`kyle-mic-button ${recording ? "is-recording" : ""}`} disabled={!preferences.aiConsent || busy || sending} aria-label={recording ? "Stop and send recording" : audioMode === "analyze" ? "Record music or sound for Kyle to analyze" : "Record a voice note for transcription"} aria-pressed={recording} title={recording ? "Stop and send recording" : audioMode === "analyze" ? "Record a song, sound, or meme clip" : "Record a voice note"} onClick={() => void startVoiceRecording()}><ChatIcon name={recording ? "close" : "mic"} size={18} /></button>
            <button type="submit" disabled={!preferences.aiConsent || sending || recording || (!draft.trim() && !selectedFile)} aria-label="Send message"><ChatIcon name="send" size={18} /></button>
            <span className={recording ? "is-recording" : ""}>{recording ? `Recording ${String(Math.floor(recordingSeconds / 60)).padStart(2, "0")}:${String(recordingSeconds % 60).padStart(2, "0")} · tap stop to send` : sending ? streamStatus : "Enter to send · Shift + Enter for a new line"}</span>
          </form>
        </main>
      </div>
    </section>
  );
}
