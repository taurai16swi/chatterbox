"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type {
  ConversationAccentColor,
  ConversationBackground,
  ConversationSummary,
  GroupMemberRow,
} from "@/lib/supabase/database.types";
import { ChatIcon } from "./chat-icon";

type Appearance = {
  accent_color: ConversationAccentColor;
  background: ConversationBackground;
};

type ConversationControls = {
  muted: boolean;
  archived: boolean;
  clearedAt: string | null;
  messageExpirySeconds: number | null;
  incognitoMode: boolean;
};

type ContactOption = {
  user_id: string;
  display_name: string;
  chatter_tag: string | null;
  avatar_url: string | null;
};

type Member = GroupMemberRow & { avatar_url: string | null };

const accents: Array<{ color: ConversationAccentColor; label: string }> = [
  { color: "#5B4BDB", label: "Chatterbox violet" },
  { color: "#147D92", label: "Lagoon teal" },
  { color: "#C44569", label: "Rose" },
  { color: "#B56B16", label: "Amber" },
  { color: "#36845B", label: "Forest" },
  { color: "#455A7A", label: "Slate blue" },
];

const wallpapers: Array<{ value: ConversationBackground; label: string }> = [
  { value: "night", label: "Night pattern" },
  { value: "plain", label: "Plain charcoal" },
  { value: "mist", label: "Soft mist" },
  { value: "lavender", label: "Violet dusk" },
  { value: "sand", label: "Warm sand" },
];

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "C";
}

function MemberAvatar({ member }: { member: { display_name: string; avatar_url: string | null } }) {
  return (
    <span className="chat-settings-avatar" aria-hidden="true">
      {initials(member.display_name)}
      {/* eslint-disable-next-line @next/next/no-img-element -- Member photos come from short-lived, authenticated Supabase URLs. */}
      {member.avatar_url && <img src={member.avatar_url} alt="" />}
    </span>
  );
}

export function ChatSettingsDialog({
  conversation,
  appearance,
  members,
  contacts,
  currentUserId,
  loadingError,
  appearanceNotice,
  controls,
  onClose,
  onSaveAppearance,
  onSaveTitle,
  onAddMembers,
  onSetRole,
  onRemoveMember,
  onLeaveGroup,
  onSaveBehavior,
  onSetMuted,
  onClearChat,
  onDeleteChat,
}: {
  conversation: ConversationSummary;
  appearance: Appearance;
  members: Member[];
  contacts: ContactOption[];
  currentUserId: string;
  loadingError: string;
  appearanceNotice: string;
  controls: ConversationControls;
  onClose: () => void;
  onSaveAppearance: (next: Appearance) => Promise<void>;
  onSaveTitle: (title: string) => Promise<void>;
  onAddMembers: (memberIds: string[]) => Promise<void>;
  onSetRole: (userId: string, role: "admin" | "member") => Promise<void>;
  onRemoveMember: (userId: string) => Promise<void>;
  onLeaveGroup: () => Promise<void>;
  onSaveBehavior: (expirySeconds: number | null, incognitoMode: boolean) => Promise<void>;
  onSetMuted: (muted: boolean) => Promise<void>;
  onClearChat: () => Promise<void>;
  onDeleteChat: (archived: boolean) => Promise<void>;
}) {
  const [draftAppearance, setDraftAppearance] = useState(appearance);
  const [title, setTitle] = useState(conversation.title ?? "");
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expirySelection, setExpirySelection] = useState<"off" | "24h" | "7d" | "custom">(
    controls.messageExpirySeconds === null ? "off" : controls.messageExpirySeconds === 86400 ? "24h" : controls.messageExpirySeconds === 604800 ? "7d" : "custom",
  );
  const [customExpiryDays, setCustomExpiryDays] = useState(String(Math.max(1, Math.ceil((controls.messageExpirySeconds ?? 86400) / 86400))));
  const [incognitoMode, setIncognitoMode] = useState(controls.incognitoMode);

  const myMember = members.find((member) => member.user_id === currentUserId);
  const myRole = myMember?.role ?? "member";
  const canManageMembers = myRole === "owner" || myRole === "admin";
  const activeIds = useMemo(() => new Set(members.map((member) => member.user_id)), [members]);
  const addableContacts = contacts.filter((contact) => !activeIds.has(contact.user_id));
  const maximumAdditions = Math.max(0, 50 - members.length);
  const nextExpirySeconds = expirySelection === "off"
    ? null
    : expirySelection === "24h"
      ? 86400
      : expirySelection === "7d"
        ? 604800
        : Math.min(365, Math.max(1, Number(customExpiryDays) || 1)) * 86400;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "We could not save these group settings.");
    } finally {
      setBusy(false);
    }
  }

  function toggleContact(userId: string) {
    setSelectedContactIds((selected) => selected.includes(userId)
      ? selected.filter((id) => id !== userId)
      : selected.length < maximumAdditions ? [...selected, userId] : selected);
  }

  return (
    <div className="chat-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="chat-settings-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-settings-title">
        <header className="chat-settings-header">
          <div className="min-w-0">
            <p className="chat-settings-eyebrow">Conversation settings</p>
            <h2 id="chat-settings-title" className="truncate">{conversation.title ?? conversation.other_display_name ?? "Chat"}</h2>
          </div>
          <button type="button" className="chat-icon-button" onClick={onClose} aria-label="Close chat settings">×</button>
        </header>

        {(error || loadingError) && <p className="chat-settings-error" role="alert">{error || loadingError}</p>}

        <div className="chat-settings-scroll">
          <section className="chat-settings-section" aria-labelledby="appearance-heading">
            <div>
              <h3 id="appearance-heading">Chat appearance</h3>
              <p>Only you see these colors and wallpaper.</p>
              {appearanceNotice && <p className="chat-settings-local-note" role="status">{appearanceNotice}</p>}
            </div>
            <div className="chat-settings-field">
              <span className="chat-settings-label">Accent color</span>
              <div className="chat-accent-options" role="group" aria-label="Accent color">
                {accents.map((accent) => (
                  <button
                    key={accent.color}
                    type="button"
                    aria-label={accent.label}
                    aria-pressed={draftAppearance.accent_color === accent.color}
                    title={accent.label}
                    className="chat-accent-option"
                    style={{ "--swatch-color": accent.color } as CSSProperties}
                    onClick={() => setDraftAppearance((current) => ({ ...current, accent_color: accent.color }))}
                  />
                ))}
              </div>
            </div>
            <label className="chat-settings-field">
              <span className="chat-settings-label">Message background</span>
              <select
                value={draftAppearance.background}
                onChange={(event) => setDraftAppearance((current) => ({ ...current, background: event.target.value as ConversationBackground }))}
                className="chat-settings-input"
              >
                {wallpapers.map((wallpaper) => <option key={wallpaper.value} value={wallpaper.value}>{wallpaper.label}</option>)}
              </select>
            </label>
            <button
              type="button"
              className="chat-primary-button"
              disabled={busy || (draftAppearance.accent_color === appearance.accent_color && draftAppearance.background === appearance.background)}
              onClick={() => void run(() => onSaveAppearance(draftAppearance))}
            >
              {busy ? "Saving…" : "Save appearance"}
            </button>
          </section>

          <section className="chat-settings-section" aria-labelledby="privacy-heading">
            <div>
              <h3 id="privacy-heading">Privacy and chat controls</h3>
              <p>Muting, clearing and deleting affect your account. Disappearing messages apply to everyone.</p>
            </div>
            <button type="button" className="chat-secondary-button" disabled={busy} onClick={() => void run(() => onSetMuted(!controls.muted))}>
              {controls.muted ? "Unmute notifications" : "Mute notifications"}
            </button>
            <label className="chat-settings-field">
              <span className="chat-settings-label">Disappearing messages</span>
              <select value={expirySelection} onChange={(event) => setExpirySelection(event.target.value as typeof expirySelection)} className="chat-settings-input">
                <option value="off">Off</option>
                <option value="24h">After 24 hours</option>
                <option value="7d">After 7 days</option>
                <option value="custom">Custom days</option>
              </select>
            </label>
            {expirySelection === "custom" && <label className="chat-settings-field"><span className="chat-settings-label">Delete messages after (1–365 days)</span><input type="number" min={1} max={365} value={customExpiryDays} onChange={(event) => setCustomExpiryDays(event.target.value)} className="chat-settings-input" /></label>}
            <label className="chat-incognito-option">
              <input type="checkbox" checked={incognitoMode} onChange={(event) => setIncognitoMode(event.target.checked)} />
              <span><strong>Incognito chat</strong><small>Leaving this chat permanently deletes its messages for everyone.</small></span>
            </label>
            <button type="button" className="chat-secondary-button" disabled={busy || (nextExpirySeconds === controls.messageExpirySeconds && incognitoMode === controls.incognitoMode)} onClick={() => void run(async () => {
              if (!controls.incognitoMode && incognitoMode && !window.confirm("Incognito chat deletes every message for all participants when you leave. Turn it on?")) return;
              await onSaveBehavior(nextExpirySeconds, incognitoMode);
            })}>Save privacy settings</button>
            <div className="chat-settings-action-row">
              <button type="button" className="chat-secondary-button" disabled={busy} onClick={() => { if (window.confirm("Clear messages from your view? Other participants will keep their copy.")) void run(onClearChat); }}>Clear chat</button>
              <button type="button" className="chat-secondary-button" disabled={busy} onClick={() => { const nextArchived = !controls.archived; if (window.confirm(nextArchived ? "Archive this chat? You can find it in Archived and unarchive it later." : "Move this chat back to your recent conversations?")) void run(() => onDeleteChat(nextArchived)); }}>{controls.archived ? "Unarchive chat" : "Archive chat"}</button>
            </div>
          </section>

          {conversation.conversation_type === "group" && (
            <>
              <section className="chat-settings-section" aria-labelledby="group-name-heading">
                <div>
                  <h3 id="group-name-heading">Group name</h3>
                  <p>{canManageMembers ? "Owners and admins can update the group name." : "Only group owners and admins can change this."}</p>
                </div>
                <div className="chat-settings-inline-form">
                  <input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} aria-label="Group name" disabled={!canManageMembers} className="chat-settings-input" />
                  {canManageMembers && <button type="button" className="chat-secondary-button" disabled={busy || !title.trim() || title.trim() === conversation.title} onClick={() => void run(() => onSaveTitle(title.trim()))}>Save</button>}
                </div>
              </section>

              <section className="chat-settings-section" aria-labelledby="members-heading">
                <div className="chat-settings-section-title">
                  <div>
                    <h3 id="members-heading">Members</h3>
                    <p>{members.length} of 50 people · your role: {myRole}</p>
                  </div>
                  <ChatIcon name="group" size={19} />
                </div>
                <div className="chat-member-list">
                  {members.map((member) => {
                    const isMe = member.user_id === currentUserId;
                    const canRemove = !isMe && member.role !== "owner" && (
                      myRole === "owner" || (myRole === "admin" && member.role === "member")
                    );
                    return (
                      <div className="chat-member-row" key={member.user_id}>
                        <MemberAvatar member={member} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate">{member.display_name}{isMe ? " (you)" : ""}</p>
                          <span>{member.role}{member.chatter_tag ? ` · @${member.chatter_tag}` : ""}</span>
                        </div>
                        {myRole === "owner" && !isMe && member.role !== "owner" && (
                          <button type="button" className="chat-member-action" disabled={busy} onClick={() => void run(() => onSetRole(member.user_id, member.role === "admin" ? "member" : "admin"))}>
                            {member.role === "admin" ? "Remove admin" : "Make admin"}
                          </button>
                        )}
                        {canRemove && <button type="button" className="chat-member-remove" disabled={busy} onClick={() => void run(() => onRemoveMember(member.user_id))}>Remove</button>}
                      </div>
                    );
                  })}
                </div>
              </section>

              {canManageMembers && (
                <section className="chat-settings-section" aria-labelledby="add-members-heading">
                  <div className="chat-settings-section-title">
                    <div>
                      <h3 id="add-members-heading">Add people</h3>
                      <p>Choose from your accepted contacts.</p>
                    </div>
                    <span className="chat-settings-count">{selectedContactIds.length}/{maximumAdditions}</span>
                  </div>
                  {addableContacts.length === 0 ? (
                    <p className="chat-settings-empty">All your contacts are already in this group.</p>
                  ) : (
                    <div className="chat-contact-list">
                      {addableContacts.map((contact) => (
                        <label className="chat-contact-option" key={contact.user_id}>
                          <input
                            type="checkbox"
                            checked={selectedContactIds.includes(contact.user_id)}
                            disabled={busy || maximumAdditions === 0 || (!selectedContactIds.includes(contact.user_id) && selectedContactIds.length >= maximumAdditions)}
                            onChange={() => toggleContact(contact.user_id)}
                          />
                          <MemberAvatar member={{ display_name: contact.display_name, avatar_url: contact.avatar_url }} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{contact.display_name}</span>
                            <span className="block truncate">@{contact.chatter_tag}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    className="chat-secondary-button"
                    disabled={busy || selectedContactIds.length === 0}
                    onClick={() => void run(async () => {
                      await onAddMembers(selectedContactIds);
                      setSelectedContactIds([]);
                    })}
                  >
                    Add selected
                  </button>
                </section>
              )}

              <section className="chat-settings-leave">
                <div>
                  <h3>Leave this group</h3>
                  <p>{myRole === "owner" ? "Ownership transfers to the oldest admin, or the longest-serving member." : "You can rejoin later if a group admin adds you."}</p>
                </div>
                <button type="button" className="chat-danger-button" disabled={busy} onClick={() => {
                  if (window.confirm("Leave this group chat?")) void run(onLeaveGroup);
                }}>Leave group</button>
              </section>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
