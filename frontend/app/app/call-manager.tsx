"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChatIcon } from "./chat-icon";
import { startCallRinging } from "./call-audio";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { isStaleCallSession, isStartingOutgoingCall } from "@/lib/supabase/call-session";
import type { CallMediaKind, CallSessionRow, CallSignalRow, ConversationSummary } from "@/lib/supabase/database.types";
import { GroupCallManager } from "./group-call-manager";

type CallStage = "incoming" | "calling" | "connecting" | "active";
type ActiveCall = { session: CallSessionRow; peerName: string; stage: CallStage };

async function callApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const result = await response.json().catch(() => null) as { error?: string; message?: string } | null;
  if (!response.ok) throw new Error(result?.message ?? "The call could not be completed.");
  return result as T;
}

function safeName(conversation: ConversationSummary | undefined) {
  return conversation?.other_display_name ?? "Chatterbox contact";
}

export function CallManager({
  currentUserId,
  conversations,
  selectedConversation,
}: {
  currentUserId: string;
  conversations: ConversationSummary[];
  selectedConversation: ConversationSummary | null;
}) {
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [callError, setCallError] = useState("");
  const [callNotice, setCallNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [groupCallActive, setGroupCallActive] = useState(false);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [cameraFacingMode, setCameraFacingMode] = useState<"user" | "environment">("user");
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [actionsTarget, setActionsTarget] = useState<HTMLElement | null>(null);
  const activeCallRef = useRef<ActiveCall | null>(null);
  const conversationsRef = useRef(conversations);
  const startingCallConversationIdRef = useRef<string | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const signalChannelRef = useRef<ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null>(null);
  const signalPollRef = useRef<number | null>(null);
  const seenSignalsRef = useRef(new Set<string>());
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const offerResolverRef = useRef<((offer: RTCSessionDescriptionInit) => void) | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    if (activeCall?.stage !== "incoming" && activeCall?.stage !== "calling") return;
    return startCallRinging(activeCall.stage === "incoming" ? "incoming" : "outgoing");
  }, [activeCall?.session.id, activeCall?.stage]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setActionsTarget(document.getElementById("chatterbox-call-actions"));
    });
    return () => { active = false; };
  }, [selectedConversation?.conversation_id]);

  useEffect(() => {
    const output = remoteVideoRef.current;
    if (!output) return;
    output.srcObject = remoteStream;
    let cancelled = false;
    if (remoteStream) {
      void output.play().then(() => {
        if (!cancelled) setPlaybackBlocked(false);
      }).catch(() => {
        if (!cancelled) setPlaybackBlocked(true);
      });
    }
    return () => { cancelled = true; };
  }, [remoteStream]);

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
  }, [localStream]);

  useEffect(() => () => {
    const session = activeCallRef.current?.session;
    if (session) {
      void fetch(`/api/v1/calls/${session.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "end" }),
        keepalive: true,
      }).catch(() => undefined);
    }
    peerConnectionRef.current?.close();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    if (signalPollRef.current !== null) window.clearInterval(signalPollRef.current);
    if (signalChannelRef.current) void createSupabaseBrowserClient().removeChannel(signalChannelRef.current);
  }, []);

  const cleanupLocalCall = useCallback((notice = "") => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
    if (signalPollRef.current !== null) window.clearInterval(signalPollRef.current);
    signalPollRef.current = null;
    peerConnectionRef.current?.close();
    peerConnectionRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setPlaybackBlocked(false);
    setActiveCall(null);
    activeCallRef.current = null;
    pendingCandidatesRef.current = [];
    pendingOfferRef.current = null;
    offerResolverRef.current = null;
    seenSignalsRef.current.clear();
    setCallError("");
    setCallNotice(notice);
    setMicrophoneEnabled(true);
    setCameraEnabled(true);
    setCameraFacingMode("user");
    if (signalChannelRef.current) {
      void createSupabaseBrowserClient().removeChannel(signalChannelRef.current);
      signalChannelRef.current = null;
    }
  }, []);

  const updateActiveCall = useCallback((next: ActiveCall) => {
    activeCallRef.current = next;
    setActiveCall(next);
  }, []);

  const postSignal = useCallback(async (
    callId: string,
    signalType: CallSignalRow["signal_type"],
    payload: RTCSessionDescriptionInit | RTCIceCandidateInit,
  ) => {
    await callApi(`/api/v1/calls/${callId}/signals`, {
      method: "POST",
      body: JSON.stringify({ signalType, payload }),
    });
  }, []);

  const applySignal = useCallback(async (signal: CallSignalRow) => {
    const current = activeCallRef.current;
    if (!current || current.session.id !== signal.call_id || signal.sender_id === currentUserId) return;
    if (seenSignalsRef.current.has(signal.id)) return;
    seenSignalsRef.current.add(signal.id);

    if (signal.signal_type === "offer") {
      const offer = signal.payload as unknown as RTCSessionDescriptionInit;
      pendingOfferRef.current = offer;
      offerResolverRef.current?.(offer);
      return;
    }

    const connection = peerConnectionRef.current;
    if (!connection) return;
    if (signal.signal_type === "answer") {
      if (!connection.remoteDescription) {
        await connection.setRemoteDescription(signal.payload as unknown as RTCSessionDescriptionInit);
        for (const candidate of pendingCandidatesRef.current.splice(0)) {
          await connection.addIceCandidate(candidate).catch(() => undefined);
        }
        // An SDP answer is not proof that media is connected; ICE decides that.
      }
      return;
    }

    const candidate = signal.payload as RTCIceCandidateInit;
    if (connection.remoteDescription) {
      await connection.addIceCandidate(candidate).catch(() => undefined);
    } else {
      pendingCandidatesRef.current.push(candidate);
    }
  }, [currentUserId]);

  const subscribeToSignals = useCallback(async (callId: string) => {
    const supabase = createSupabaseBrowserClient();
    if (signalPollRef.current !== null) window.clearInterval(signalPollRef.current);
    if (signalChannelRef.current) await supabase.removeChannel(signalChannelRef.current);
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new Error("Please sign in again to start a call.");
    await supabase.realtime.setAuth(data.session.access_token);
    if (activeCallRef.current?.session.id !== callId) throw new Error("Call ended during setup.");
    const channel = supabase
      .channel(`call-signals:${callId}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "call_signals",
        filter: `call_id=eq.${callId}`,
      }, (payload) => {
        void applySignal(payload.new as CallSignalRow).catch(() => setCallError("Call setup could not receive a signal."));
      });
    signalChannelRef.current = channel;

    // Realtime is the fast path; repeated authenticated reads recover missed
    // events and keep signaling usable while a channel reconnects.
    channel.subscribe();
    let polling = false;
    const refreshSignals = async () => {
      if (polling || activeCallRef.current?.session.id !== callId) return;
      polling = true;
      try {
        const result = await callApi<{ signals: CallSignalRow[] }>(`/api/v1/calls/${callId}/signals`);
        for (const signal of result.signals) await applySignal(signal);
      } finally {
        polling = false;
      }
    };
    await refreshSignals();
    if (activeCallRef.current?.session.id !== callId) throw new Error("Call ended during setup.");
    signalPollRef.current = window.setInterval(() => {
      void refreshSignals().catch(() => {
        if (activeCallRef.current?.session.id === callId) setCallError("Call signaling was interrupted. Check your connection.");
      });
    }, 2000);
  }, [applySignal]);

  const createPeerConnection = useCallback(async (call: ActiveCall, stream: MediaStream) => {
    const { iceServers } = await callApi<{ iceServers: RTCIceServer[] }>("/api/v1/calls/ice");
    if (activeCallRef.current?.session.id !== call.session.id) throw new Error("Call ended during setup.");
    const connection = new RTCPeerConnection({ iceServers });
    peerConnectionRef.current = connection;
    stream.getTracks().forEach((track) => connection.addTrack(track, stream));
    connection.ontrack = (event) => {
      const remote = event.streams[0];
      if (remote) setRemoteStream(remote);
    };
    connection.onicecandidate = (event) => {
      if (!event.candidate) return;
      void postSignal(call.session.id, "candidate", event.candidate.toJSON())
        .catch(() => setCallError("The network connection could not be shared with the other caller."));
    };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === "failed") {
        setCallError("This network could not connect the call. A TURN relay is needed on restrictive networks.");
      }
      if (connection.connectionState === "connected") {
        setCallError("");
        const latest = activeCallRef.current;
        if (latest?.session.id === call.session.id) updateActiveCall({ ...latest, stage: "active" });
      }
    };
    return connection;
  }, [postSignal, updateActiveCall]);

  const acquireMedia = useCallback(async (mediaKind: CallMediaKind) => {
    if (!window.isSecureContext) {
      throw new Error("Audio and video calls need a secure HTTPS connection on this device.");
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Your browser does not support audio or video calls.");
    }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: mediaKind === "video" });
    } catch (mediaError) {
      if (mediaError instanceof DOMException && mediaError.name === "NotAllowedError") {
        throw new Error("Allow microphone and camera access to place this call.");
      }
      if (mediaError instanceof DOMException && mediaError.name === "NotFoundError") {
        throw new Error("A microphone or camera could not be found on this device.");
      }
      throw new Error("We could not start the microphone or camera.");
    }
  }, []);

  const handleCallSession = useCallback((session: CallSessionRow) => {
    if (session.caller_id !== currentUserId && session.callee_id !== currentUserId) return;
    const matchingConversation = conversationsRef.current.find((conversation) =>
      conversation.conversation_id === session.conversation_id
      && conversation.conversation_type === "direct"
      && conversation.other_user_id === (session.caller_id === currentUserId ? session.callee_id : session.caller_id),
    );
    if (!matchingConversation) return;

    const existing = activeCallRef.current;
    if (!existing && groupCallActive && session.status === "ringing" && session.callee_id === currentUserId) {
      void callApi(`/api/v1/calls/${session.id}`, { method: "PATCH", body: JSON.stringify({ action: "decline" }) }).catch(() => undefined);
      return;
    }
    if (isStaleCallSession(existing?.session ?? null, session)) return;
    if (existing && existing.session.id !== session.id) {
      if (session.status === "ringing" && session.callee_id === currentUserId) {
        void callApi(`/api/v1/calls/${session.id}`, { method: "PATCH", body: JSON.stringify({ action: "decline" }) }).catch(() => undefined);
      }
      return;
    }

    if (session.status === "ended" || session.status === "declined" || Date.parse(session.expires_at) <= Date.now()) {
      if (existing?.session.id === session.id) cleanupLocalCall(session.status === "declined" ? "Call declined." : "Call ended.");
      return;
    }

    if (isStartingOutgoingCall(existing?.session.id ?? null, startingCallConversationIdRef.current, session, currentUserId)) return;

    if (!existing && (session.caller_id === currentUserId || session.status === "accepted")) {
      void callApi(`/api/v1/calls/${session.id}`, { method: "PATCH", body: JSON.stringify({ action: "end" }) }).catch(() => undefined);
      return;
    }

    const stage: CallStage = session.callee_id === currentUserId
      ? (session.status === "accepted" ? "connecting" : "incoming")
      : session.status === "accepted" ? "connecting" : "calling";
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => {
      const current = activeCallRef.current;
      if (current?.session.id !== session.id) return;
      const action = current.stage === "incoming" ? "decline" : "end";
      void callApi(`/api/v1/calls/${session.id}`, { method: "PATCH", body: JSON.stringify({ action }) })
        .catch(() => undefined)
        .finally(() => cleanupLocalCall(action === "decline" ? "Missed call." : "Call ended."));
    }, Math.max(1000, Date.parse(session.expires_at) - Date.now()));
    updateActiveCall({ session, peerName: safeName(matchingConversation), stage: existing?.stage === "active" && session.status === "accepted" ? "active" : stage });
    setCallNotice("");
  }, [cleanupLocalCall, currentUserId, groupCallActive, updateActiveCall]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let active = true;
    const channel = supabase
      .channel(`active-calls:${currentUserId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "call_sessions" }, (payload) => {
        const session = payload.new as CallSessionRow;
        if (session?.id) handleCallSession(session);
      });
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!active || !data.session) return;
      await supabase.realtime.setAuth(data.session.access_token);
      if (active) channel.subscribe();
    }).catch(() => {
      // Polling below still checks authenticated call state.
    });

    // Realtime can reconnect or race the initial conversation load. Poll as a
    // fallback so an incoming call or accepted state is not permanently lost.
    let polling = false;
    const refreshCalls = async () => {
      if (polling) return;
      polling = true;
      const previousId = activeCallRef.current?.session.id;
      try {
        const result = await callApi<{ calls: CallSessionRow[] }>("/api/v1/calls");
        if (!active) return;
        for (const session of result.calls) handleCallSession(session);
        if (previousId && !startingCallConversationIdRef.current
          && result.calls.length < 10 // A full page may omit a still-active call.
          && activeCallRef.current?.session.id === previousId
          && !result.calls.some((session) => session.id === previousId)) {
          cleanupLocalCall("Call ended.");
        }
      } catch {
        if (active && !activeCallRef.current) setCallNotice("Live calls are unavailable. Check your connection and call configuration.");
      } finally {
        polling = false;
      }
    };
    void refreshCalls();
    const interval = window.setInterval(() => void refreshCalls(), 5000);
    return () => {
      active = false;
      window.clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [cleanupLocalCall, currentUserId, handleCallSession]);

  async function startCall(mediaKind: CallMediaKind) {
    if (!selectedConversation || selectedConversation.conversation_type !== "direct" || activeCallRef.current || groupCallActive || busy) return;
    setBusy(true);
    setCallError("");
    setCallNotice("");
    startingCallConversationIdRef.current = selectedConversation.conversation_id;
    let startedCallId: string | null = null;
    try {
      const result = await callApi<{ call: CallSessionRow }>("/api/v1/calls", {
        method: "POST",
        body: JSON.stringify({ conversationId: selectedConversation.conversation_id, mediaKind }),
      });
      startedCallId = result.call.id;
      const started: ActiveCall = { session: result.call, peerName: safeName(selectedConversation), stage: "calling" };
      updateActiveCall(started);
      timeoutRef.current = window.setTimeout(() => {
        const current = activeCallRef.current;
        if (current?.session.id !== result.call.id) return;
        void callApi(`/api/v1/calls/${result.call.id}`, { method: "PATCH", body: JSON.stringify({ action: "end" }) })
          .catch(() => undefined)
          .finally(() => cleanupLocalCall("No answer. The call ended."));
      }, Math.max(1000, Date.parse(result.call.expires_at) - Date.now()));

      const stream = await acquireMedia(mediaKind);
      if ((activeCallRef.current as ActiveCall | null)?.session.id !== result.call.id) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error("Call ended while waiting for microphone permission.");
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      const connection = await createPeerConnection(started, stream);
      await subscribeToSignals(result.call.id);
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      await postSignal(result.call.id, "offer", offer);
    } catch (startError) {
      const message = startError instanceof Error ? startError.message : "We could not start that call.";
      if (startedCallId) void callApi(`/api/v1/calls/${startedCallId}`, { method: "PATCH", body: JSON.stringify({ action: "end" }) }).catch(() => undefined);
      if ((activeCallRef.current as ActiveCall | null)?.session.id === startedCallId) {
        cleanupLocalCall();
        setCallError(message);
      } else if (!activeCallRef.current && !startedCallId) {
        setCallError(message);
      }
    } finally {
      startingCallConversationIdRef.current = null;
      setBusy(false);
    }
  }

  async function waitForOffer() {
    if (pendingOfferRef.current) return pendingOfferRef.current;
    return new Promise<RTCSessionDescriptionInit>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        offerResolverRef.current = null;
        reject(new Error("The caller did not send the call offer. Try again."));
      }, 20_000);
      offerResolverRef.current = (offer) => {
        window.clearTimeout(timer);
        offerResolverRef.current = null;
        resolve(offer);
      };
      if (pendingOfferRef.current) offerResolverRef.current(pendingOfferRef.current);
    });
  }

  async function acceptCall() {
    const current = activeCallRef.current;
    if (!current || current.stage !== "incoming" || busy) return;
    setBusy(true);
    setCallError("");
    try {
      const accepted = await callApi<{ call: CallSessionRow }>(`/api/v1/calls/${current.session.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "accept" }),
      });
      const connecting = { ...current, session: accepted.call, stage: "connecting" as const };
      updateActiveCall(connecting);
      const stream = await acquireMedia(current.session.media_kind);
      if (activeCallRef.current?.session.id !== current.session.id) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error("Call ended while waiting for microphone permission.");
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      const connection = await createPeerConnection(connecting, stream);
      await subscribeToSignals(current.session.id);
      const offer = await waitForOffer();
      await connection.setRemoteDescription(offer);
      for (const candidate of pendingCandidatesRef.current.splice(0)) {
        await connection.addIceCandidate(candidate).catch(() => undefined);
      }
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      await postSignal(current.session.id, "answer", answer);
      // Show Connected only when the peer connection actually connects.
    } catch (acceptError) {
      const message = acceptError instanceof Error ? acceptError.message : "We could not answer that call.";
      const session = activeCallRef.current?.session;
      if (session?.id === current.session.id) {
        void callApi(`/api/v1/calls/${session.id}`, { method: "PATCH", body: JSON.stringify({ action: "end" }) }).catch(() => undefined);
        cleanupLocalCall();
        setCallError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function declineCall() {
    const session = activeCallRef.current?.session;
    if (!session) return;
    setBusy(true);
    try {
      await callApi(`/api/v1/calls/${session.id}`, { method: "PATCH", body: JSON.stringify({ action: "decline" }) });
      cleanupLocalCall("Call declined.");
    } catch (declineError) {
      setCallError(declineError instanceof Error ? declineError.message : "We could not decline that call.");
    } finally {
      setBusy(false);
    }
  }

  async function endCall() {
    const session = activeCallRef.current?.session;
    if (!session) return;
    setBusy(true);
    try {
      await callApi(`/api/v1/calls/${session.id}`, { method: "PATCH", body: JSON.stringify({ action: "end" }) });
      cleanupLocalCall("Call ended.");
    } catch (endError) {
      setCallError(endError instanceof Error ? endError.message : "We could not end that call.");
    } finally {
      setBusy(false);
    }
  }

  function toggleMicrophone() {
    const nextEnabled = !microphoneEnabled;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = nextEnabled; });
    setMicrophoneEnabled(nextEnabled);
  }

  function toggleCamera() {
    const nextEnabled = !cameraEnabled;
    localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = nextEnabled; });
    setCameraEnabled(nextEnabled);
  }

  async function switchCamera() {
    const stream = localStreamRef.current;
    const currentTrack = stream?.getVideoTracks()[0];
    if (!stream || !currentTrack || !navigator.mediaDevices?.getUserMedia || busy) return;
    const nextFacingMode = cameraFacingMode === "user" ? "environment" : "user";
    setBusy(true);
    setCallError("");
    let replacementTrack: MediaStreamTrack | null = null;
    try {
      const replacementStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: nextFacingMode } } });
      replacementTrack = replacementStream.getVideoTracks()[0] ?? null;
      if (!replacementTrack) throw new Error("A camera could not be found on this device.");
      replacementTrack.enabled = cameraEnabled;
      const sender = peerConnectionRef.current?.getSenders().find((item) => item.track?.kind === "video");
      if (!sender) throw new Error("The camera is not connected to this call yet.");
      await sender.replaceTrack(replacementTrack);
      const updatedStream = new MediaStream([...stream.getAudioTracks(), replacementTrack]);
      currentTrack.stop();
      localStreamRef.current = updatedStream;
      setLocalStream(updatedStream);
      setCameraFacingMode(nextFacingMode);
    } catch (switchError) {
      replacementTrack?.stop();
      setCallError(switchError instanceof Error ? switchError.message : "We could not switch cameras.");
    } finally {
      setBusy(false);
    }
  }

  const canCall = Boolean(selectedConversation?.conversation_type === "direct" && selectedConversation.other_user_id);
  const hasActiveCall = Boolean(activeCall) || groupCallActive;
  const mediaLabel = activeCall?.session.media_kind === "video" ? "Video call" : "Voice call";

  const actions = (
    <div className="chat-call-actions">
      <button type="button" className="chat-icon-button" aria-label="Start voice call" title="Voice call" disabled={!canCall || hasActiveCall || busy} onClick={() => void startCall("audio")}>
        <ChatIcon name="phone" />
      </button>
      <button type="button" className="chat-icon-button" aria-label="Start video call" title="Video call" disabled={!canCall || hasActiveCall || busy} onClick={() => void startCall("video")}>
        <ChatIcon name="video" />
      </button>
    </div>
  );

  const callMessage = !activeCall && (callError || callNotice) ? (
    <p className="chat-call-toast" role="status">{callError || callNotice}<button type="button" onClick={() => { setCallError(""); setCallNotice(""); }} aria-label="Dismiss call message">×</button></p>
  ) : null;

  const callDialog = activeCall ? (
    <div className="chat-call-backdrop" role="presentation">
      <section className="chat-call-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-call-title">
        <header className="chat-call-header">
          <div className="min-w-0"><p className="chat-call-eyebrow">{activeCall.stage === "incoming" ? "Incoming" : mediaLabel}</p><h2 id="chat-call-title" className="truncate">{activeCall.peerName}</h2></div>
          <span className={`chat-call-state ${activeCall.stage === "active" ? "is-active" : ""}`}>{activeCall.stage === "incoming" ? "Ringing" : activeCall.stage === "calling" ? "Calling…" : activeCall.stage === "connecting" ? "Connecting…" : "Connected"}</span>
        </header>
        <div className={`chat-call-media ${activeCall.session.media_kind === "audio" ? "is-audio" : ""}`}>
          {activeCall.session.media_kind === "video" && remoteStream
            ? <video ref={remoteVideoRef} autoPlay playsInline className="chat-call-remote-video" />
            : <div className="chat-call-avatar"><span>{activeCall.peerName.slice(0, 1).toUpperCase()}</span><strong>{activeCall.peerName}</strong></div>}
          {localStream && activeCall.session.media_kind === "video" && <video ref={localVideoRef} autoPlay muted playsInline className="chat-call-local-video" />}
          {activeCall.session.media_kind === "audio" && <video ref={remoteVideoRef} autoPlay playsInline className="chat-call-audio-output" />}
        </div>
        <p className="chat-call-network-note">Keep Chatterbox open on both devices. Calls may fail on some networks; switch to a stable connection if setup stalls.</p>
        {callError && <p role="alert" className="chat-call-error">{callError}</p>}
        {playbackBlocked && <button type="button" className="chat-call-control" onClick={() => {
          void remoteVideoRef.current?.play().then(() => setPlaybackBlocked(false)).catch(() => setCallError("Could not play call audio. Check your browser audio settings."));
        }}>Enable call audio</button>}
        {activeCall.stage === "incoming" ? (
          <div className="chat-call-controls">
            <button type="button" disabled={busy} className="chat-call-answer" onClick={() => void acceptCall()}><span>✓</span> Answer</button>
            <button type="button" disabled={busy} className="chat-call-decline" onClick={() => void declineCall()}><span>×</span> Decline</button>
          </div>
        ) : (
          <div className="chat-call-controls">
            <button type="button" disabled={busy || !localStream?.getAudioTracks().length} aria-pressed={!microphoneEnabled} className="chat-call-control" onClick={toggleMicrophone}><span>{microphoneEnabled ? "Mic" : "Muted"}</span></button>
            {activeCall.session.media_kind === "video" && <>
              <button type="button" disabled={busy || !localStream?.getVideoTracks().length} aria-pressed={!cameraEnabled} className="chat-call-control" onClick={toggleCamera}><span>{cameraEnabled ? "Camera off" : "Camera on"}</span></button>
              <button type="button" disabled={busy || !localStream?.getVideoTracks().length} className="chat-call-control" onClick={() => void switchCamera()}><span>{cameraFacingMode === "user" ? "Use rear camera" : "Use front camera"}</span></button>
            </>}
            <button type="button" disabled={busy} className="chat-call-decline" onClick={() => void endCall()}><span>×</span> End call</button>
          </div>
        )}
      </section>
    </div>
  ) : null;

  return (
    <>
      {actionsTarget && createPortal(actions, actionsTarget)}
      {typeof document !== "undefined" && callMessage && createPortal(callMessage, document.body)}
      {typeof document !== "undefined" && callDialog && createPortal(callDialog, document.body)}
      <GroupCallManager
        currentUserId={currentUserId}
        conversations={conversations}
        selectedConversation={selectedConversation}
        disabled={Boolean(activeCall) || busy}
        onActiveChange={setGroupCallActive}
      />
    </>
  );
}
