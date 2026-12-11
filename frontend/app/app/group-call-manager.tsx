"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { CallMediaKind, CallSessionRow, CallSignalRow, ConversationSummary } from "@/lib/supabase/database.types";
import { ChatIcon } from "./chat-icon";
import { startCallRinging } from "./call-audio";

type GroupMember = { user_id: string; display_name: string; chatter_tag: string | null; avatar_url?: string | null };
type GroupPeer = { session: CallSessionRow; connection: RTCPeerConnection; stream: MediaStream; seen: Set<string>; candidates: RTCIceCandidateInit[]; makingOffer: boolean };

async function groupCallApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const result = await response.json().catch(() => null) as { error?: string; message?: string } | null;
  if (!response.ok) throw new Error(result?.message ?? "The group call could not be completed.");
  return result as T;
}

function GroupVideo({ stream, muted = false }: { stream: MediaStream; muted?: boolean }) {
  return <video data-group-call-media ref={(element) => {
    if (!element) return;
    if (element.srcObject !== stream) element.srcObject = stream;
    void element.play().catch(() => undefined);
  }} autoPlay playsInline muted={muted} className="h-full w-full object-cover" />;
}

export function GroupCallManager({
  currentUserId,
  conversations,
  selectedConversation,
  disabled = false,
  onActiveChange,
}: {
  currentUserId: string;
  conversations: ConversationSummary[];
  selectedConversation: ConversationSummary | null;
  disabled?: boolean;
  onActiveChange: (active: boolean) => void;
}) {
  const [actionsTarget, setActionsTarget] = useState<HTMLElement | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [addingMembers, setAddingMembers] = useState(false);
  const [requestedKind, setRequestedKind] = useState<CallMediaKind>("audio");
  const [callKind, setCallKind] = useState<CallMediaKind>("audio");
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [inviteError, setInviteError] = useState("");
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [activeSessions, setActiveSessions] = useState<CallSessionRow[]>([]);
  const [incomingSession, setIncomingSession] = useState<CallSessionRow | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Array<{ callId: string; userId: string; stream: MediaStream }>>([]);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [cameraFacingMode, setCameraFacingMode] = useState<"user" | "environment">("user");
  const [busy, setBusy] = useState(false);
  const [callError, setCallError] = useState("");
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const conversationRowsRef = useRef(conversations);
  const activeConversationIdRef = useRef<string | null>(null);
  const activeConferenceIdRef = useRef<string | null>(null);
  const activeSessionsRef = useRef<CallSessionRow[]>([]);
  const incomingSessionRef = useRef<CallSessionRow | null>(null);
  const isHostRef = useRef(false);
  const peersRef = useRef(new Map<string, GroupPeer>());
  const localStreamRef = useRef<MediaStream | null>(null);
  const pollingRef = useRef(false);

  useEffect(() => { conversationRowsRef.current = conversations; }, [conversations]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) setActionsTarget(document.getElementById("chatterbox-call-actions")); });
    return () => { active = false; };
  }, [selectedConversation?.conversation_id]);
  useEffect(() => { onActiveChange(Boolean(activeConversationId || incomingSession)); }, [activeConversationId, incomingSession, onActiveChange]);
  useEffect(() => { activeConversationIdRef.current = activeConversationId; }, [activeConversationId]);
  useEffect(() => { activeSessionsRef.current = activeSessions; }, [activeSessions]);
  useEffect(() => { incomingSessionRef.current = incomingSession; }, [incomingSession]);
  useEffect(() => {
    if (!incomingSession?.id) return;
    return startCallRinging();
  }, [incomingSession?.id]);

  const setPeerTiles = useCallback(() => {
    setRemoteStreams(Array.from(peersRef.current.values()).filter((peer) => peer.stream.getTracks().length > 0)
      .map((peer) => ({ callId: peer.session.id, userId: peer.session.caller_id === currentUserId ? peer.session.callee_id : peer.session.caller_id, stream: peer.stream })));
  }, [currentUserId]);

  const closePeer = useCallback((callId: string) => {
    const peer = peersRef.current.get(callId);
    if (!peer) return;
    peer.connection.close();
    peersRef.current.delete(callId);
    setPeerTiles();
  }, [setPeerTiles]);

  const clearConference = useCallback((message = "") => {
    for (const peer of peersRef.current.values()) peer.connection.close();
    peersRef.current.clear();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStreams([]);
    setActiveConversationId(null);
    activeConversationIdRef.current = null;
    activeConferenceIdRef.current = null;
    isHostRef.current = false;
    setIsHost(false);
    setActiveSessions([]);
    activeSessionsRef.current = [];
    setIncomingSession(null);
    incomingSessionRef.current = null;
    setInviteOpen(false);
    setBusy(false);
    setCallError("");
    setPlaybackBlocked(false);
    setMicrophoneEnabled(true);
    setCameraEnabled(true);
    setCameraFacingMode("user");
    if (message) setCallError(message);
  }, []);

  const loadGroupMembers = useCallback(async (conversationId: string) => {
    setMembersLoading(true);
    try {
      const result = await groupCallApi<{ members: GroupMember[] }>(`/api/v1/conversations/${conversationId}/members`);
      setMembers(result.members);
    } finally {
      setMembersLoading(false);
    }
  }, []);

  const acquireStream = useCallback(async (kind: CallMediaKind) => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error("Calls need a secure connection and a browser with microphone support.");
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === "video" });
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotAllowedError") throw new Error("Allow microphone and camera access to join this call.");
      if (error instanceof DOMException && error.name === "NotFoundError") throw new Error("A microphone or camera could not be found on this device.");
      throw new Error("We could not start the microphone or camera.");
    }
  }, []);

  const postSignal = useCallback(async (callId: string, signalType: CallSignalRow["signal_type"], payload: RTCSessionDescriptionInit | RTCIceCandidateInit) => {
    await groupCallApi(`/api/v1/calls/${callId}/signals`, { method: "POST", body: JSON.stringify({ signalType, payload }) });
  }, []);

  const negotiate = useCallback(async (peer: GroupPeer) => {
    if (!isHostRef.current || peer.makingOffer || peer.connection.signalingState !== "stable") return;
    peer.makingOffer = true;
    try {
      const offer = await peer.connection.createOffer();
      if (peer.connection.signalingState !== "stable") return;
      await peer.connection.setLocalDescription(offer);
      if (peer.connection.localDescription) await postSignal(peer.session.id, "offer", peer.connection.localDescription);
    } catch {
      setCallError("We could not update the group call connection.");
    } finally {
      peer.makingOffer = false;
    }
  }, [postSignal]);

  const createPeer = useCallback(async (session: CallSessionRow, role: "host" | "member", stream: MediaStream) => {
    if (peersRef.current.has(session.id)) return peersRef.current.get(session.id)!;
    const { iceServers } = await groupCallApi<{ iceServers: RTCIceServer[] }>("/api/v1/calls/ice");
    const connection = new RTCPeerConnection({ iceServers });
    const peer: GroupPeer = { session, connection, stream: new MediaStream(), seen: new Set(), candidates: [], makingOffer: false };
    peersRef.current.set(session.id, peer);
    stream.getTracks().forEach((track) => connection.addTrack(track, stream));
    if (role === "host") {
      for (const other of peersRef.current.values()) {
        if (other.session.id === session.id) continue;
        other.stream.getTracks().forEach((track) => {
          if (track.readyState === "live") connection.addTrack(track, other.stream);
        });
      }
    }
    connection.onicecandidate = (event) => {
      if (event.candidate) void postSignal(session.id, "candidate", event.candidate.toJSON()).catch(() => setCallError("The network connection could not be shared with a group member."));
    };
    connection.ontrack = (event) => {
      const source = event.streams[0] ?? new MediaStream([event.track]);
      for (const track of source.getTracks()) if (!peer.stream.getTracks().some((existing) => existing.id === track.id)) peer.stream.addTrack(track);
      setPeerTiles();
      if (role === "host") {
        for (const other of peersRef.current.values()) {
          if (other.session.id === session.id || other.session.caller_id !== currentUserId) continue;
          for (const track of source.getTracks()) {
            if (track.readyState === "live" && !other.connection.getSenders().some((sender) => sender.track?.id === track.id)) {
              other.connection.addTrack(track, source);
            }
          }
        }
      }
    };
    connection.onnegotiationneeded = () => { if (role === "host") void negotiate(peer); };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === "failed") setCallError("A group member could not connect. Check the network and try again.");
      if (connection.connectionState === "connected") setCallError("");
    };
    return peer;
  }, [currentUserId, negotiate, postSignal, setPeerTiles]);

  const handleSignal = useCallback(async (peer: GroupPeer, signal: CallSignalRow) => {
    if (signal.sender_id === currentUserId || peer.seen.has(signal.id)) return;
    peer.seen.add(signal.id);
    if (signal.signal_type === "offer" && !isHostRef.current) {
      await peer.connection.setRemoteDescription(signal.payload as unknown as RTCSessionDescriptionInit);
      for (const candidate of peer.candidates.splice(0)) await peer.connection.addIceCandidate(candidate).catch(() => undefined);
      const answer = await peer.connection.createAnswer();
      await peer.connection.setLocalDescription(answer);
      if (peer.connection.localDescription) await postSignal(peer.session.id, "answer", peer.connection.localDescription);
      return;
    }
    if (signal.signal_type === "answer" && isHostRef.current) {
      if (peer.connection.signalingState === "have-local-offer") {
        await peer.connection.setRemoteDescription(signal.payload as unknown as RTCSessionDescriptionInit);
        for (const candidate of peer.candidates.splice(0)) await peer.connection.addIceCandidate(candidate).catch(() => undefined);
      }
      void negotiate(peer);
      return;
    }
    if (signal.signal_type === "candidate") {
      const candidate = signal.payload as RTCIceCandidateInit;
      if (peer.connection.remoteDescription) await peer.connection.addIceCandidate(candidate).catch(() => undefined);
      else peer.candidates.push(candidate);
    }
  }, [currentUserId, negotiate, postSignal]);

  const syncCalls = useCallback(async () => {
    if (pollingRef.current) return;
    pollingRef.current = true;
    try {
      const result = await groupCallApi<{ calls: CallSessionRow[] }>("/api/v1/calls");
      const groupIds = new Set(conversationRowsRef.current.filter((conversation) => conversation.conversation_type === "group").map((conversation) => conversation.conversation_id));
      const groupCalls = result.calls.filter((call) => groupIds.has(call.conversation_id));
      const currentId = activeConversationIdRef.current;
      const pendingIncoming = incomingSessionRef.current;
      if (pendingIncoming && !groupCalls.some((call) => call.id === pendingIncoming.id)) {
        setIncomingSession(null);
        incomingSessionRef.current = null;
      }
      if (!currentId && !incomingSessionRef.current) {
        const ringing = groupCalls.find((call) => call.callee_id === currentUserId && call.status === "ringing");
        if (ringing && disabled) {
          void groupCallApi(`/api/v1/calls/${ringing.id}`, { method: "PATCH", body: JSON.stringify({ action: "decline" }) }).catch(() => undefined);
        } else if (ringing) {
          const conversation = conversationRowsRef.current.find((item) => item.conversation_id === ringing.conversation_id);
          setIncomingSession(ringing);
          incomingSessionRef.current = ringing;
          void loadGroupMembers(ringing.conversation_id).catch(() => undefined);
          if (conversation?.title) setCallError("");
        }
      }
      if (!currentId) return;
      const conferenceId = activeConferenceIdRef.current;
      const calls = groupCalls.filter((call) => call.conversation_id === currentId && call.conference_id === conferenceId);
      setActiveSessions(calls);
      activeSessionsRef.current = calls;
      const activeIds = new Set(calls.map((call) => call.id));
      for (const callId of Array.from(peersRef.current.keys())) if (!activeIds.has(callId)) closePeer(callId);
      if (!calls.length) {
        clearConference("The group call ended.");
        return;
      }
      if (!isHostRef.current) return;
      const stream = localStreamRef.current;
      if (!stream) return;
      for (const call of calls) {
        if (call.caller_id !== currentUserId || peersRef.current.has(call.id)) continue;
        try { await createPeer(call, "host", stream); }
        catch { setCallError("We could not connect to a group member."); }
      }
      await Promise.all(Array.from(peersRef.current.values()).map(async (peer) => {
        try {
          const data = await groupCallApi<{ signals: CallSignalRow[] }>(`/api/v1/calls/${peer.session.id}/signals`);
          for (const signal of data.signals) await handleSignal(peer, signal);
        } catch { setCallError("Group call signaling was interrupted. Check your connection."); }
      }));
    } finally {
      pollingRef.current = false;
    }
  }, [clearConference, closePeer, createPeer, currentUserId, disabled, handleSignal, loadGroupMembers]);

  useEffect(() => {
    void syncCalls().catch(() => undefined);
    const timer = window.setInterval(() => { void syncCalls().catch(() => undefined); }, 1500);
    return () => window.clearInterval(timer);
  }, [syncCalls]);

  useEffect(() => () => {
    const ids = new Set([...activeSessionsRef.current.map((call) => call.id), ...Array.from(peersRef.current.keys())]);
    for (const id of ids) {
      void fetch(`/api/v1/calls/${id}`, { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "end" }), keepalive: true }).catch(() => undefined);
    }
    for (const peer of peersRef.current.values()) peer.connection.close();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function openInvites(kind: CallMediaKind, add = false) {
    const targetId = add ? activeConversationIdRef.current : selectedConversation?.conversation_id;
    if (!targetId || (!add && selectedConversation?.conversation_type !== "group")) return;
    setRequestedKind(kind);
    setAddingMembers(add);
    setMemberIds([]);
    setInviteError("");
    setInviteOpen(true);
    void loadGroupMembers(targetId).catch((error) => setInviteError(error instanceof Error ? error.message : "We could not load group members."));
  }

  async function beginGroupCall(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const conversationId = addingMembers ? activeConversationIdRef.current : selectedConversation?.conversation_id;
    if (!conversationId || (!addingMembers && selectedConversation?.conversation_type !== "group") || memberIds.length < 1 || busy) return;
    if (addingMembers && !activeConferenceIdRef.current) { setInviteError("This group call is no longer available."); return; }
    setBusy(true);
    setInviteError("");
    setCallError("");
    try {
      let stream = localStreamRef.current;
      if (!addingMembers || !stream) {
        stream = await acquireStream(requestedKind);
        localStreamRef.current = stream;
        setLocalStream(stream);
        setCallKind(requestedKind);
      }
      const result = await groupCallApi<{ calls: CallSessionRow[] }>("/api/v1/calls", {
        method: "POST",
        body: JSON.stringify({ conversationId, mediaKind: addingMembers ? callKind : requestedKind, participantIds: memberIds, ...(addingMembers ? { conferenceId: activeConferenceIdRef.current } : {}) }),
      });
      if (!addingMembers) {
        const conferenceId = result.calls[0]?.conference_id;
        if (!conferenceId) throw new Error("The group call could not be created.");
        isHostRef.current = true;
        setIsHost(true);
        setActiveConversationId(conversationId);
        activeConversationIdRef.current = conversationId;
        activeConferenceIdRef.current = conferenceId;
      }
      setInviteOpen(false);
      setMemberIds([]);
      const active = [...activeSessionsRef.current, ...result.calls];
      setActiveSessions(active);
      activeSessionsRef.current = active;
      for (const session of result.calls) await createPeer(session, "host", stream);
    } catch (error) {
      setInviteError(error instanceof Error ? error.message : "We could not start the group call.");
      if (!addingMembers && !activeConversationIdRef.current) {
        localStreamRef.current?.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
        setLocalStream(null);
      }
    } finally {
      setBusy(false);
    }
  }

  async function acceptIncoming() {
    const incoming = incomingSessionRef.current;
    if (!incoming || busy) return;
    setBusy(true);
    setCallError("");
    try {
      const accepted = await groupCallApi<{ call: CallSessionRow }>(`/api/v1/calls/${incoming.id}`, { method: "PATCH", body: JSON.stringify({ action: "accept" }) });
      const stream = await acquireStream(accepted.call.media_kind);
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCallKind(accepted.call.media_kind);
      isHostRef.current = false;
      setIsHost(false);
      setActiveConversationId(accepted.call.conversation_id);
      activeConversationIdRef.current = accepted.call.conversation_id;
      activeConferenceIdRef.current = accepted.call.conference_id;
      setIncomingSession(null);
      incomingSessionRef.current = null;
      setActiveSessions([accepted.call]);
      activeSessionsRef.current = [accepted.call];
      await createPeer(accepted.call, "member", stream);
    } catch (error) {
      setCallError(error instanceof Error ? error.message : "We could not join the call.");
      void groupCallApi(`/api/v1/calls/${incoming.id}`, { method: "PATCH", body: JSON.stringify({ action: "end" }) }).catch(() => undefined);
      clearConference();
    } finally {
      setBusy(false);
    }
  }

  async function declineIncoming() {
    const incoming = incomingSessionRef.current;
    if (!incoming) return;
    setBusy(true);
    try {
      await groupCallApi(`/api/v1/calls/${incoming.id}`, { method: "PATCH", body: JSON.stringify({ action: "decline" }) });
      setIncomingSession(null);
      incomingSessionRef.current = null;
    } catch (error) { setCallError(error instanceof Error ? error.message : "We could not decline that call."); }
    finally { setBusy(false); }
  }

  async function endConference() {
    const calls = activeSessionsRef.current;
    setBusy(true);
    await Promise.all(calls.map((call) => groupCallApi(`/api/v1/calls/${call.id}`, { method: "PATCH", body: JSON.stringify({ action: "end" }) }).catch(() => undefined)));
    clearConference("Group call ended.");
  }

  function toggleTrack(kind: "audio" | "video") {
    const enabled = kind === "audio" ? !microphoneEnabled : !cameraEnabled;
    localStreamRef.current?.getTracks().filter((track) => track.kind === kind).forEach((track) => { track.enabled = enabled; });
    if (kind === "audio") setMicrophoneEnabled(enabled); else setCameraEnabled(enabled);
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
      const senders = Array.from(peersRef.current.values()).flatMap((peer) => peer.connection.getSenders());
      const localSenders = senders.filter((sender) => sender.track === currentTrack);
      if (!localSenders.length) throw new Error("The camera is not connected to this call yet.");
      await Promise.all(localSenders.map((sender) => sender.replaceTrack(replacementTrack)));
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

  const conversation = conversations.find((item) => item.conversation_id === (activeConversationId ?? incomingSession?.conversation_id));
  const activeMemberIds = new Set(activeSessions.map((session) => session.callee_id));
  const inviteCandidates = members.filter((member) => member.user_id !== currentUserId && !activeMemberIds.has(member.user_id));
  const actions = selectedConversation?.conversation_type === "group" ? <div className="chat-call-actions">
    <button type="button" className="chat-icon-button" aria-label="Start group voice call" title="Group voice call" disabled={disabled || busy || Boolean(activeConversationId) || Boolean(incomingSession)} onClick={() => openInvites("audio")}><ChatIcon name="phone" /></button>
    <button type="button" className="chat-icon-button" aria-label="Start group video call" title="Group video call" disabled={disabled || busy || Boolean(activeConversationId) || Boolean(incomingSession)} onClick={() => openInvites("video")}><ChatIcon name="video" /></button>
  </div> : null;

  const inviteDialog = inviteOpen ? <div className="fixed inset-0 z-[91] flex items-center justify-center bg-black/70 p-4">
    <form onSubmit={(event) => void beginGroupCall(event)} className="max-h-[90vh] w-full max-w-lg overflow-hidden rounded-3xl border border-[#3b4244] bg-[#171d1f] text-[#eef3f1] shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="group-call-invite-title">
      <header className="flex items-center justify-between border-b border-[#30383a] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#aaa0ff]">{addingMembers ? "Group call" : requestedKind === "video" ? "Video call" : "Voice call"}</p><h2 id="group-call-invite-title" className="mt-1 text-lg font-bold">{addingMembers ? "Add people" : "Invite group members"}</h2></div><button type="button" onClick={() => setInviteOpen(false)} aria-label="Close" className="rounded-lg px-3 py-2 text-lg text-[#aab4b1]">×</button></header>
      <div className="max-h-[55vh] space-y-2 overflow-y-auto p-4">
        <p className="px-1 text-xs text-[#9ba6a3]">Choose up to {Math.max(0, 7 - activeSessions.length)} members. Calls support one host and up to seven invited members.</p>
        {membersLoading && <p className="py-8 text-center text-sm text-[#9ba6a3]">Loading group members…</p>}
        {!membersLoading && inviteCandidates.length === 0 && <p className="py-8 text-center text-sm text-[#9ba6a3]">There are no more members to add.</p>}
        {inviteCandidates.map((member) => <label key={member.user_id} className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-white/5"><input type="checkbox" checked={memberIds.includes(member.user_id)} disabled={!memberIds.includes(member.user_id) && (memberIds.length >= 7 - activeSessions.length || memberIds.length >= inviteCandidates.length)} onChange={(event) => setMemberIds((current) => event.target.checked ? [...current, member.user_id] : current.filter((id) => id !== member.user_id))} className="accent-[#9185ff]" /><span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#302d4c] text-sm font-bold text-[#d2ccff]">{member.display_name.slice(0, 1).toUpperCase()}</span><span className="min-w-0 flex-1 truncate text-sm">{member.display_name}</span><span className="truncate text-[10px] text-[#899491]">{member.chatter_tag ? `@${member.chatter_tag}` : ""}</span></label>)}
        {inviteError && <p role="alert" className="rounded-xl bg-rose-950/50 px-3 py-2 text-xs text-rose-200">{inviteError}</p>}
      </div>
      <footer className="flex justify-end gap-2 border-t border-[#30383a] px-5 py-4"><button type="button" onClick={() => setInviteOpen(false)} className="rounded-xl px-4 py-2.5 text-xs font-semibold text-[#b4bfbc]">Cancel</button><button type="submit" disabled={busy || memberIds.length === 0 || membersLoading} className="rounded-xl bg-[#7164e8] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-45">{busy ? "Connecting…" : addingMembers ? "Add to call" : `Start ${requestedKind} call`}</button></footer>
    </form>
  </div> : null;

  const callDialog = (activeConversationId || incomingSession) ? <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-3 sm:p-5" role="presentation">
    <section className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-[#3b4244] bg-[#171d1f] text-[#eef3f1] shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="group-call-title">
      <header className="flex items-center justify-between gap-4 border-b border-[#30383a] px-5 py-4"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#aaa0ff]">{incomingSession ? "Incoming group call" : callKind === "video" ? "Group video call" : "Group voice call"}</p><h2 id="group-call-title" className="truncate text-lg font-bold">{conversation?.title || "Chatterbox group"}</h2></div><span className="rounded-full bg-[#252d2f] px-3 py-1 text-xs text-[#c4cecb]">{incomingSession ? "Ringing" : `${activeSessions.filter((call) => call.status === "accepted").length} connected`}</span></header>
      {incomingSession ? <div className="p-6 text-center"><p className="text-sm text-[#b8c2bf]">A group member is inviting you to join.</p><div className="mt-5 flex justify-center gap-3"><button type="button" disabled={busy} onClick={() => void acceptIncoming()} className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white">Answer</button><button type="button" disabled={busy} onClick={() => void declineIncoming()} className="rounded-xl bg-rose-700 px-5 py-3 text-sm font-bold text-white">Decline</button></div>{callError && <p role="alert" className="mt-4 text-xs text-rose-200">{callError}</p>}</div> : <>
        <div className={`grid gap-2 p-3 ${callKind === "video" ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2"}`}>
          {localStream && <div className="relative aspect-video overflow-hidden rounded-2xl bg-[#242b2d]">{callKind === "video" ? <GroupVideo stream={localStream} muted /> : <audio data-group-call-media ref={(element) => { if (element && element.srcObject !== localStream) element.srcObject = localStream; }} autoPlay muted />}<span className="absolute bottom-2 left-2 rounded-lg bg-black/60 px-2 py-1 text-xs">You</span></div>}
          {remoteStreams.map((tile) => {
            const name = members.find((member) => member.user_id === tile.userId)?.display_name ?? "Group member";
            return <div key={tile.callId} className="relative aspect-video overflow-hidden rounded-2xl bg-[#242b2d]">{callKind === "video" ? <GroupVideo stream={tile.stream} /> : <audio data-group-call-media ref={(element) => { if (element && element.srcObject !== tile.stream) element.srcObject = tile.stream; void element?.play().catch(() => setPlaybackBlocked(true)); }} autoPlay />}{callKind === "video" && <span className="absolute bottom-2 left-2 rounded-lg bg-black/60 px-2 py-1 text-xs">{name}</span>}</div>;
          })}
          {callKind === "audio" && remoteStreams.length === 0 && <div className="flex aspect-video items-center justify-center rounded-2xl bg-[#242b2d] text-sm text-[#aab4b1]">Waiting for members to answer…</div>}
        </div>
        {callError && <p role="alert" className="mx-5 rounded-xl bg-rose-950/50 px-3 py-2 text-xs text-rose-200">{callError}</p>}
        {playbackBlocked && <button type="button" onClick={() => {
          const players = Array.from(document.querySelectorAll<HTMLMediaElement>("[data-group-call-media]"));
          void Promise.all(players.map((player) => player.play())).then(() => setPlaybackBlocked(false)).catch(() => setCallError("Could not play group call audio. Check your browser audio settings."));
        }} className="mx-5 mt-3 rounded-lg bg-[#302d4c] px-3 py-2 text-xs">Enable audio</button>}
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-[#30383a] p-4">
          <button type="button" disabled={!localStream} aria-pressed={!microphoneEnabled} onClick={() => toggleTrack("audio")} className="rounded-xl border border-[#465052] px-4 py-2.5 text-xs font-semibold">{microphoneEnabled ? "Mute" : "Unmute"}</button>
          {callKind === "video" && <>
            <button type="button" disabled={!localStream || busy} aria-pressed={!cameraEnabled} onClick={() => toggleTrack("video")} className="rounded-xl border border-[#465052] px-4 py-2.5 text-xs font-semibold">{cameraEnabled ? "Camera off" : "Camera on"}</button>
            <button type="button" disabled={!localStream || busy} onClick={() => void switchCamera()} className="rounded-xl border border-[#465052] px-4 py-2.5 text-xs font-semibold">{cameraFacingMode === "user" ? "Use rear camera" : "Use front camera"}</button>
          </>}
          {isHost && <button type="button" onClick={() => openInvites(callKind, true)} className="rounded-xl border border-[#465052] px-4 py-2.5 text-xs font-semibold">＋ Add people</button>}
          <button type="button" disabled={busy} onClick={() => void endConference()} className="rounded-xl bg-rose-700 px-5 py-2.5 text-xs font-bold text-white">End call</button>
        </div>
        <p className="px-5 pb-4 text-center text-[10px] text-[#899491]">Keep Chatterbox open during the call. Up to eight people can join.</p>
      </>}
    </section>
  </div> : null;

  return <>
    {actionsTarget && actions && createPortal(actions, actionsTarget)}
    {typeof document !== "undefined" && inviteDialog && createPortal(inviteDialog, document.body)}
    {typeof document !== "undefined" && callDialog && createPortal(callDialog, document.body)}
  </>;
}
