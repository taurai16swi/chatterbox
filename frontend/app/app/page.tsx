"use client";

import { FormEvent, type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { EmojiPicker, type EmojiSelection } from "./emoji-picker";
import { ChatSettingsDialog } from "./chat-settings-dialog";
import { ProfileDetailsDialog } from "./profile-details-dialog";
import { ChatIcon, type ChatIconName } from "./chat-icon";
import { CallManager } from "./call-manager";
import { SocialHub } from "./social-hub";
import { ChannelsHub } from "./channels-hub";
import { KyleHub } from "./kyle-hub";
import { BrandLogo } from "../brand-logo";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type {
  ConversationSummary,
  ConversationAccentColor,
  ConversationBackground,
  FollowRequestRow,
  GroupMemberRow,
  CustomEmojiRow,
  ProfileRow,
  UserNotificationRow,
  UserStoryRow,
  StoryVisibility,
  MessageKind,
} from "@/lib/supabase/database.types";

type Contact = {
  user_id: string;
  display_name: string;
  chatter_tag: string | null;
  avatar_path: string | null;
  avatar_url: string | null;
};

type ContactRequest = {
  request_id: string;
  from_user_id: string;
  from_display_name: string;
  from_chatter_tag: string | null;
  to_user_id: string;
  to_display_name: string;
  to_chatter_tag: string | null;
  status: "pending";
  created_at: string;
};

type SearchProfile = {
  id: string;
  display_name: string;
  chatter_tag: string;
  avatar_path: string | null;
  avatar_url: string | null;
  about: string;
};

type ProfileView = ProfileRow & { avatar_url: string | null };

type Message = {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  client_message_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_mime_type: string | null;
  attachment_size: number | null;
  attachment_url?: string | null;
  expires_at: string | null;
  message_kind?: MessageKind;
  metadata?: Record<string, unknown>;
  view_once_opened?: boolean;
  event?: {
    id: string;
    title: string;
    description: string;
    location: string;
    starts_at: string;
  } | null;
  reply_to_message_id?: string | null;
  story_reply_to_id?: string | null;
  replyTo?: {
    id: string;
    sender_id: string | null;
    body: string;
    deleted_at: string | null;
    sender_display_name?: string | null;
  } | null;
  sender_display_name?: string | null;
  reactions?: Array<{ reaction: string; count: number; reactedByMe: boolean }>;
  deliveryStatus?: "sent" | "delivered" | "read" | "received";
};

type CustomEmoji = CustomEmojiRow & { image_url: string };
type UserStory = UserStoryRow & {
  author_display_name: string;
  author_chatter_tag: string | null;
  author_avatar_url: string | null;
  media_url: string | null;
  viewed_by_me: boolean;
  viewer_count: number | null;
  viewers: Array<{ viewer_id: string; viewed_at: string }>;
  my_reaction: string | null;
  reactions: Array<{ reactor_id: string; reaction: string; created_at: string }>;
};

const storyVisibilityOptions: Array<{ value: StoryVisibility; label: string; description: string }> = [
  { value: "contacts", label: "My contacts", description: "People who accepted your contact request." },
  { value: "followers", label: "My followers", description: "People whose follow requests you accepted." },
  { value: "following", label: "People I follow", description: "People you accepted to follow." },
  { value: "everyone", label: "Everyone", description: "Any Chatterbox user, except people you blocked." },
  { value: "nobody", label: "Only me", description: "Your status stays visible only to you." },
];

type Notification = UserNotificationRow;
type MainPanel = "chats" | "people" | "notifications" | "requests" | "statuses" | "feed" | "channels" | "kyle" | "profile" | "calls";
type NotificationFilter = "all" | "messages" | "requests" | "statuses";
const primaryNavItems: Array<{ id: Exclude<MainPanel, "requests">; label: string; icon: ChatIconName; color: string }> = [
  { id: "chats", label: "Chats", icon: "chats", color: "text-[#c3adff]" },
  { id: "people", label: "People", icon: "people", color: "text-[#f1c46e]" },
  { id: "notifications", label: "Notifications", icon: "bell", color: "text-[#f08c8b]" },
  { id: "statuses", label: "Statuses", icon: "status", color: "text-[#8ee1b8]" },
  { id: "calls", label: "Calls", icon: "phone", color: "text-[#8ee1b8]" },
  { id: "feed", label: "Feed", icon: "feed", color: "text-[#f1c46e]" },
  { id: "channels", label: "Channels", icon: "channels", color: "text-[#c3adff]" },
  { id: "kyle", label: "Kyle", icon: "sparkles", color: "text-[#8ee1b8]" },
];
type ChatAppearance = { accent_color: ConversationAccentColor; background: ConversationBackground };
type ConversationControls = {
  muted: boolean;
  archived: boolean;
  clearedAt: string | null;
  messageExpirySeconds: number | null;
  incognitoMode: boolean;
};
type GroupMember = GroupMemberRow & { avatar_url: string | null };
type PresenceEntry = { user_id: string; presence_status: "online" | "offline" | "hidden"; last_seen_at: string | null };
type OpenedViewOnceContent = {
  messageId: string;
  body: string;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  attachmentUrl: string | null;
};

declare global {
  interface Window {
    ChatterboxAndroid?: {
      supportsSecureWindow(): boolean;
      setSensitiveScreen(enabled: boolean): void;
    };
  }
}

const defaultChatAppearance: ChatAppearance = { accent_color: "#5B4BDB", background: "night" };
const chatAccentColors: ConversationAccentColor[] = ["#5B4BDB", "#147D92", "#C44569", "#B56B16", "#36845B", "#455A7A"];
const chatBackgrounds: ConversationBackground[] = ["plain", "mist", "lavender", "sand", "night"];

function chatAppearanceStorageKey(userId: string, conversationId: string) {
  return `chatterbox:chat-appearance:v1:${userId}:${conversationId}`;
}

function readStoredChatAppearance(userId: string, conversationId: string): ChatAppearance | null {
  try {
    const raw = window.localStorage.getItem(chatAppearanceStorageKey(userId, conversationId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ChatAppearance>;
    if (
      chatAccentColors.includes(parsed.accent_color as ConversationAccentColor) &&
      chatBackgrounds.includes(parsed.background as ConversationBackground)
    ) {
      return { accent_color: parsed.accent_color as ConversationAccentColor, background: parsed.background as ConversationBackground };
    }
    window.localStorage.removeItem(chatAppearanceStorageKey(userId, conversationId));
  } catch {
    return null;
  }
  return null;
}

function storeChatAppearance(userId: string, conversationId: string, appearance: ChatAppearance) {
  try {
    window.localStorage.setItem(chatAppearanceStorageKey(userId, conversationId), JSON.stringify(appearance));
    return true;
  } catch {
    return false;
  }
}

function clearStoredChatAppearance(userId: string, conversationId: string) {
  try {
    window.localStorage.removeItem(chatAppearanceStorageKey(userId, conversationId));
  } catch {
    // The server copy is still authoritative if local storage is unavailable.
  }
}

const allowedStoryMediaTypes = new Set([
  "image/jpeg", "image/png", "image/webp", "image/avif", "video/mp4", "video/webm",
]);
const maximumStoryMediaSize = 10 * 1024 * 1024;

const reactionOptions = ["👍", "❤️", "😂", "😮", "🎉", "🙏"];
const storyQuickReactions = ["❤️", "😂", "🔥", "👏", "👍", "🥰", "😮", "🎉"];

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set("Content-Type", "application/json");
  const response = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    ...init,
    headers,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new ApiError(payload.message ?? payload.error ?? "That request failed.", response.status);
  }
  return payload as T;
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "C";
}

function Avatar({
  name,
  src,
  size = "md",
}: {
  name: string;
  src?: string;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass = size === "lg" ? "h-14 w-14 text-lg" : size === "sm" ? "h-9 w-9 text-xs" : "h-11 w-11 text-sm";
  return (
    <span className={`chat-avatar relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E9E6FF] font-bold text-[#5B4BDB] ${sizeClass}`} aria-hidden="true">
      <span>{initials(name)}</span>
      {/* eslint-disable-next-line @next/next/no-img-element -- Supabase avatar URLs are user-managed and rendered as tiny, unoptimized circles. */}
      {src && <img src={src} alt="" className="absolute inset-0 h-full w-full rounded-full object-cover" onError={(event) => { event.currentTarget.hidden = true; }} />}
    </span>
  );
}

function ProfileSetup({
  initialProfile,
  onSave,
  busy,
  error,
}: {
  initialProfile: ProfileView | null;
  onSave: (displayName: string, chatterTag: string) => Promise<unknown>;
  busy: boolean;
  error: string;
}) {
  const [displayName, setDisplayName] = useState(initialProfile?.display_name ?? "");
  const [chatterTag, setChatterTag] = useState(initialProfile?.chatter_tag ?? "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSave(displayName, chatterTag);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8F7FF] px-4 py-10 text-[#201A4B]">
      <form onSubmit={submit} className="w-full max-w-lg rounded-[2rem] border border-[#E8E5FA] bg-white p-8 shadow-xl sm:p-10">
        <div className="mb-6 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFEDFF] text-2xl text-[#5B4BDB]">✦</div>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#796FE0]">One last step</p>
        <h1 className="mt-2 text-3xl font-bold">Set up your profile</h1>
        <p className="mt-3 text-sm leading-6 text-[#746E92]">Choose a unique display name and ChatterTag so people can find you.</p>
        {error && <p role="alert" className="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <label className="mt-6 block text-sm font-semibold">
          Display name
          <input required maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="mt-2 w-full rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB] focus:ring-2 focus:ring-[#5B4BDB]/15" />
        </label>
        <label className="mt-4 block text-sm font-semibold">
          ChatterTag
          <div className="mt-2 flex items-center rounded-xl border border-[#DDD7FF] px-4 focus-within:border-[#5B4BDB] focus-within:ring-2 focus-within:ring-[#5B4BDB]/15">
            <span className="text-[#8A84A6]">@</span>
            <input required minLength={3} maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9_.-]{2,29}" value={chatterTag.replace(/^@/, "")} onChange={(event) => setChatterTag(event.target.value.replace(/^@/, ""))} className="w-full border-0 px-2 py-3 outline-none" />
          </div>
          <span className="mt-1 block text-xs font-normal text-[#8A84A6]">3–30 letters, numbers, dots, underscores or hyphens.</span>
        </label>
        <button disabled={busy} className="mt-7 w-full rounded-xl bg-[#5B4BDB] px-5 py-3.5 font-semibold text-white transition hover:bg-[#4939C9] disabled:opacity-50">{busy ? "Saving…" : "Save and continue"}</button>
      </form>
    </main>
  );
}

function ProfileEditor({
  profile,
  busy,
  error,
  now,
  onClose,
  onSave,
}: {
  profile: ProfileView;
  busy: boolean;
  error: string;
  now: number | null;
  onClose: () => void;
  onSave: (
    displayName: string,
    chatterTag: string,
    about: string,
    photo: File | null,
    removePhoto: boolean,
    links: string[],
  ) => Promise<boolean>;
}) {
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [chatterTag, setChatterTag] = useState(profile.chatter_tag ?? "");
  const [about, setAbout] = useState(profile.about ?? "");
  const [linksText, setLinksText] = useState((profile.links ?? []).join("\n"));
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoError, setPhotoError] = useState("");
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!photo) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setPhotoPreview(reader.result);
    };
    reader.readAsDataURL(photo);
    return () => {
      reader.onload = null;
      if (reader.readyState === FileReader.LOADING) reader.abort();
    };
  }, [photo]);

  const availableAt = Date.parse(profile.chatter_tag_updated_at) + 30 * 24 * 60 * 60 * 1000;
  const tagLocked = Boolean(profile.chatter_tag) && (now === null || availableAt > now);
  const currentPhoto = removePhoto ? undefined : photoPreview || profile.avatar_url || undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const links = linksText.split("\n").map((link) => link.trim()).filter(Boolean);
    if (await onSave(displayName, chatterTag, about, photo, removePhoto, links)) onClose();
  }

  function selectPhoto(file: File | undefined) {
    setPhotoError("");
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) {
      setPhotoError("Choose a JPG, PNG, WebP or AVIF image.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhotoError("Profile photos must be 10 MB or smaller.");
      return;
    }
    setPhotoPreview("");
    setPhoto(file);
    setRemovePhoto(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#201A4B]/45 p-4" role="presentation">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-profile-title"
        className="max-h-[min(92vh,760px)] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#796FE0]">Make it yours</p>
            <h2 id="edit-profile-title" className="mt-2 text-2xl font-bold">Edit profile</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close profile editor" className="rounded-lg px-3 py-2 text-lg text-[#746E92] hover:bg-[#F3F1FC]">×</button>
        </div>

        <div className="mt-6 flex items-center gap-4">
          <Avatar name={displayName || profile.display_name} src={currentPhoto} size="lg" />
          <div>
            <label className="inline-flex cursor-pointer rounded-xl border border-[#DDD7FF] px-4 py-2.5 text-sm font-semibold text-[#5143C9] hover:bg-[#F8F7FF]">
              Choose photo
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="sr-only"
                onChange={(event) => selectPhoto(event.target.files?.[0])}
              />
            </label>
            {(profile.avatar_path || photo) && <button type="button" onClick={() => { setPhotoPreview(""); setPhoto(null); setRemovePhoto(true); }} className="ml-3 text-sm font-medium text-[#746E92] hover:text-rose-700">Remove</button>}
            <p className="mt-2 text-xs text-[#8A84A6]">JPG, PNG, WebP or AVIF · up to 10 MB · shown as a circle</p>
          </div>
        </div>

        <label className="mt-6 block text-sm font-semibold">
          Display name
          <input required maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="mt-2 w-full rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB] focus:ring-2 focus:ring-[#5B4BDB]/15" />
          <span className="mt-1 block text-xs font-normal text-[#8A84A6]">Display names are unique across Chatterbox.</span>
        </label>

        <label className="mt-4 block text-sm font-semibold">
          ChatterTag
          <div className={`mt-2 flex items-center rounded-xl border border-[#DDD7FF] px-4 ${tagLocked ? "bg-[#F7F6FD]" : "focus-within:border-[#5B4BDB] focus-within:ring-2 focus-within:ring-[#5B4BDB]/15"}`}>
            <span className="text-[#8A84A6]">@</span>
            <input required minLength={3} maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9_.-]{2,29}" disabled={tagLocked} value={chatterTag.replace(/^@/, "")} onChange={(event) => setChatterTag(event.target.value.replace(/^@/, ""))} className="w-full border-0 bg-transparent px-2 py-3 outline-none disabled:text-[#8A84A6]" />
          </div>
          <span className="mt-1 block text-xs font-normal text-[#8A84A6]">{tagLocked ? `You can change this again on ${new Date(availableAt).toLocaleDateString()}.` : "You can change your ChatterTag once every 30 days."}</span>
        </label>

        <label className="mt-4 block text-sm font-semibold">
          Bio
          <textarea rows={4} maxLength={280} value={about} onChange={(event) => setAbout(event.target.value)} placeholder="A little about you…" className="mt-2 w-full resize-y rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB] focus:ring-2 focus:ring-[#5B4BDB]/15" />
          <span className="mt-1 block text-right text-xs font-normal text-[#8A84A6]">{about.length}/280</span>
        </label>

        <label className="mt-4 block text-sm font-semibold">
          Links <span className="font-normal text-[#8A84A6]">(up to five HTTPS links)</span>
          <textarea rows={3} value={linksText} onChange={(event) => setLinksText(event.target.value)} placeholder="https://your-campus-club.example" className="mt-2 w-full resize-y rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB] focus:ring-2 focus:ring-[#5B4BDB]/15" />
          <span className="mt-1 block text-right text-xs font-normal text-[#8A84A6]">{linksText.split("\n").filter((link) => link.trim()).length}/5</span>
        </label>

        {(photoError || error) && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{photoError || error}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#DDD7FF] px-4 py-2.5 text-sm font-semibold text-[#615A7C] hover:bg-[#F8F7FF]">Cancel</button>
          <button type="submit" disabled={busy || !displayName.trim() || !chatterTag.trim()} className="rounded-xl bg-[#5B4BDB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4939C9] disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Saving…" : "Save profile"}</button>
        </div>
      </form>
    </div>
  );
}

function EventCreator({
  busy,
  error,
  startsAt,
  minimumStartsAt,
  onStartsAtChange,
  onClose,
  onSave,
}: {
  busy: boolean;
  error: string;
  startsAt: string;
  minimumStartsAt?: string;
  onStartsAtChange: (value: string) => void;
  onClose: () => void;
  onSave: (event: { title: string; description: string; location: string; startsAt: string }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await onSave({ title, description, location, startsAt })) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#201A4B]/45 p-4" role="presentation">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="create-event-title" className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#796FE0]">Plan something together</p><h2 id="create-event-title" className="mt-2 text-2xl font-bold">Create an event</h2></div>
          <button type="button" onClick={onClose} aria-label="Close event creator" className="rounded-lg px-3 py-2 text-lg text-[#746E92] hover:bg-[#F3F1FC]">×</button>
        </div>
        <label className="mt-6 block text-sm font-semibold">Event name<input required maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Coffee this weekend" className="mt-2 w-full rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB]" /></label>
        <label className="mt-4 block text-sm font-semibold">Date and time<input required type="datetime-local" min={minimumStartsAt} value={startsAt} onChange={(event) => onStartsAtChange(event.target.value)} className="mt-2 w-full rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB]" /></label>
        <label className="mt-4 block text-sm font-semibold">Location <span className="font-normal text-[#8A84A6]">(optional)</span><input maxLength={160} value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Add a place or link" className="mt-2 w-full rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB]" /></label>
        <label className="mt-4 block text-sm font-semibold">Details <span className="font-normal text-[#8A84A6]">(optional)</span><textarea rows={3} maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What should everyone know?" className="mt-2 w-full resize-y rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB]" /></label>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={onClose} className="rounded-xl border border-[#DDD7FF] px-4 py-2.5 text-sm font-semibold text-[#615A7C]">Cancel</button><button type="submit" disabled={busy || !title.trim() || !startsAt} className="rounded-xl bg-[#5B4BDB] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Creating…" : "Share event"}</button></div>
      </form>
    </div>
  );
}

function CustomEmojiCreator({
  busy,
  error,
  onClose,
  onSave,
}: {
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (name: string, image: File) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [imageError, setImageError] = useState("");

  useEffect(() => {
    if (!image) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setPreview(reader.result);
    };
    reader.readAsDataURL(image);
    return () => {
      reader.onload = null;
      if (reader.readyState === FileReader.LOADING) reader.abort();
    };
  }, [image]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (image && await onSave(name, image)) onClose();
  }

  function selectImage(file: File | undefined) {
    setImageError("");
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setImageError("Choose a JPG, PNG, WebP or GIF image.");
      return;
    }
    if (file.size > 512 * 1024) {
      setImageError("Custom emoji images must be 512 KB or smaller.");
      return;
    }
    setPreview("");
    setImage(file);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#201A4B]/45 p-4" role="presentation">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="create-emoji-title" className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#796FE0]">Make a reaction</p><h2 id="create-emoji-title" className="mt-2 text-2xl font-bold">Create custom emoji</h2></div><button type="button" onClick={onClose} aria-label="Close emoji creator" className="rounded-lg px-3 py-2 text-lg text-[#746E92] hover:bg-[#F3F1FC]">×</button></div>
        <label className="mt-6 block text-sm font-semibold">Emoji name<input required minLength={2} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_]{1,31}" value={name} onChange={(event) => setName(event.target.value.toLowerCase())} placeholder="happy_cat" className="mt-2 w-full rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB]" /><span className="mt-1 block text-xs font-normal text-[#8A84A6]">Use it as a reaction by its name.</span></label>
        <label className="mt-4 flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-[#CFC8F5] p-4 hover:bg-[#F8F7FF]">
          {preview ? <EmojiImage src={preview} size="h-14 w-14 rounded-xl" /> : <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#F0EEFF] text-2xl">✦</span>}
          <span><span className="block text-sm font-semibold">Choose emoji image</span><span className="mt-1 block text-xs text-[#8A84A6]">PNG, JPG, WebP or GIF · up to 512 KB</span></span>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(event) => selectImage(event.target.files?.[0])} />
        </label>
        {(imageError || error) && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{imageError || error}</p>}
        <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={onClose} className="rounded-xl border border-[#DDD7FF] px-4 py-2.5 text-sm font-semibold text-[#615A7C]">Cancel</button><button type="submit" disabled={busy || !name.trim() || !image} className="rounded-xl bg-[#5B4BDB] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Create emoji"}</button></div>
      </form>
    </div>
  );
}

function localDateTime(value: number) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function isPreviewableImage(mimeType: string | null) {
  return ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(mimeType ?? "");
}

function isPreviewableVideo(mimeType: string | null) {
  return ["video/mp4", "video/webm"].includes(mimeType ?? "");
}

function EmojiImage({ src, size = "h-6 w-6" }: { src: string; size?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- Custom emoji assets are small and live in Supabase Storage.
  return <img src={src} alt="" className={`${size} object-contain`} />;
}

function MessageText({
  text,
  emojis,
  className = "whitespace-pre-wrap break-words text-sm leading-6",
}: {
  text: string;
  emojis: CustomEmoji[];
  className?: string;
}) {
  const pieces = text.split(/(\[\[cb-emoji:[0-9a-f-]{36}\]\])/gi);
  return (
    <p className={className}>
      {pieces.map((piece, index) => {
        const match = /^\[\[cb-emoji:([0-9a-f-]{36})\]\]$/i.exec(piece);
        const emoji = match ? emojis.find((item) => item.id === match[1]) : undefined;
        return emoji
          ? <span key={`${emoji.id}-${index}`} title={`:${emoji.name}:`} className="inline-flex h-6 w-6 align-middle"><EmojiImage src={emoji.image_url} size="h-6 w-6" /></span>
          : <span key={`text-${index}`}>{piece}</span>;
      })}
    </p>
  );
}

function SensitiveWatermark({ label }: { label: string }) {
  return (
    <div className="chat-sensitive-watermark" aria-hidden="true">
      {Array.from({ length: 8 }, (_, index) => <span key={index}>{label}</span>)}
    </div>
  );
}

export default function ChatterboxApp() {
  const router = useRouter();
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [requests, setRequests] = useState<ContactRequest[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [customEmojis, setCustomEmojis] = useState<CustomEmoji[]>([]);
  const [stories, setStories] = useState<UserStory[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notificationFilter, setNotificationFilter] = useState<NotificationFilter>("all");
  const [selectedId, setSelectedId] = useState("");
  const [chatSearch, setChatSearch] = useState("");
  const [chatFilter, setChatFilter] = useState<"all" | "unread" | "groups" | "archived">("all");
  const [chatSettingsOpen, setChatSettingsOpen] = useState(false);
  const [chatSettingsError, setChatSettingsError] = useState("");
  const [conversationControlsError, setConversationControlsError] = useState("");
  const [chatAppearanceState, setChatAppearanceState] = useState<{
    conversationId: string;
    appearance: ChatAppearance;
  } | null>(null);
  const [appearancePersistenceState, setAppearancePersistenceState] = useState<{
    conversationId: string;
    localOnly: boolean;
  } | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [conversationControlsState, setConversationControlsState] = useState<{
    conversationId: string;
    controls: ConversationControls;
  } | null>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [viewOnceMode, setViewOnceMode] = useState(false);
  const [openingViewOnceId, setOpeningViewOnceId] = useState("");
  const [openedViewOnceContent, setOpenedViewOnceContent] = useState<OpenedViewOnceContent | null>(null);
  const [presenceByUserId, setPresenceByUserId] = useState<Record<string, PresenceEntry>>({});
  const [nativeScreenProtectionAvailable, setNativeScreenProtectionAvailable] = useState(false);
  const [sensitiveScreenObscured, setSensitiveScreenObscured] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messageConversationId, setMessageConversationId] = useState("");
  const [loadingConversationId, setLoadingConversationId] = useState("");
  const [panel, setPanel] = useState<MainPanel>("chats");
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [profileDetailsUserId, setProfileDetailsUserId] = useState("");
  const [eventDialogOpen, setEventDialogOpen] = useState(false);
  const [eventStartsAt, setEventStartsAt] = useState("");
  const [eventError, setEventError] = useState("");
  const [emojiDialogOpen, setEmojiDialogOpen] = useState(false);
  const [emojiError, setEmojiError] = useState("");
  const [emojiPickerTarget, setEmojiPickerTarget] = useState<
    { kind: "compose" } | { kind: "sticker" } | { kind: "reaction"; message: Message } | null
  >(null);
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupMemberIds, setGroupMemberIds] = useState<string[]>([]);
  const [groupError, setGroupError] = useState("");
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [storyCaption, setStoryCaption] = useState("");
  const [storyFile, setStoryFile] = useState<File | null>(null);
  const [storyAudienceMode, setStoryAudienceMode] = useState<"default" | "everyone" | "selected">("everyone");
  const [storyRecipientIds, setStoryRecipientIds] = useState<string[]>([]);
  const [storyFollowers, setStoryFollowers] = useState<Contact[]>([]);
  const [storyFollowersLoaded, setStoryFollowersLoaded] = useState(false);
  const [storyError, setStoryError] = useState("");
  const [storyBusy, setStoryBusy] = useState(false);
  const [storyVisibility, setStoryVisibility] = useState<StoryVisibility>("contacts");
  const [storyPrivacyBusy, setStoryPrivacyBusy] = useState(false);
  const [storyPrivacyError, setStoryPrivacyError] = useState("");
  const [storyViewerUserId, setStoryViewerUserId] = useState("");
  const [shareContactOpen, setShareContactOpen] = useState(false);
  const [phoneContactName, setPhoneContactName] = useState("");
  const [phoneContactNumber, setPhoneContactNumber] = useState("");
  const [composerToolsOpen, setComposerToolsOpen] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voiceRecordingSeconds, setVoiceRecordingSeconds] = useState(0);
  const [audioAttachmentUrl, setAudioAttachmentUrl] = useState("");
  const [stickerMediaOpen, setStickerMediaOpen] = useState(false);
  const [stickerMediaFile, setStickerMediaFile] = useState<File | null>(null);
  const [stickerMediaUrl, setStickerMediaUrl] = useState("");
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const [storyViewerIndex, setStoryViewerIndex] = useState(0);
  const [storyViewersOpenForId, setStoryViewersOpenForId] = useState("");
  const [storyReactionBusyId, setStoryReactionBusyId] = useState("");
  const [editingMessageId, setEditingMessageId] = useState("");
  const [editDraft, setEditDraft] = useState("");
  const [replyTargetId, setReplyTargetId] = useState("");
  const [storyReplyTargetId, setStoryReplyTargetId] = useState("");
  const [reactionBusyKey, setReactionBusyKey] = useState("");
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchProfile[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [followRequests, setFollowRequests] = useState<FollowRequestRow[]>([]);
  const [followingUserIds, setFollowingUserIds] = useState<string[]>([]);
  const [followFeatureAvailable, setFollowFeatureAvailable] = useState(false);
  const [followError, setFollowError] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(supabaseConfigured);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [profileError, setProfileError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const stickerFileInputRef = useRef<HTMLInputElement>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceStartedAtRef = useRef(0);
  const presenceSessionIdRef = useRef("");
  const typingLastSentAtRef = useRef(0);
  const storyFileInputRef = useRef<HTMLInputElement>(null);
  const lastMessageId = messages.at(-1)?.id;
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!recordingVoice) return;
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - voiceStartedAtRef.current) / 1000);
      setVoiceRecordingSeconds(elapsed);
      if (elapsed >= 120) {
        const recorder = voiceRecorderRef.current;
        if (recorder && recorder.state !== "inactive") recorder.stop();
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [recordingVoice]);

  useEffect(() => () => {
    const recorder = voiceRecorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => () => {
    if (stickerMediaUrl) URL.revokeObjectURL(stickerMediaUrl);
  }, [stickerMediaUrl]);

  useEffect(() => {
    let active = true;
    if (!attachmentFile?.type.startsWith("audio/")) {
      queueMicrotask(() => { if (active) setAudioAttachmentUrl(""); });
      return () => { active = false; };
    }
    const previewUrl = URL.createObjectURL(attachmentFile);
    queueMicrotask(() => { if (active) setAudioAttachmentUrl(previewUrl); });
    return () => { active = false; URL.revokeObjectURL(previewUrl); };
  }, [attachmentFile]);

  const refreshNotifications = useCallback(async () => {
    const result = await api<{ notifications: Notification[] }>("/api/v1/notifications");
    const unreadInOpenChat = selectedId
      ? result.notifications.filter((notification) => notification.conversation_id === selectedId && !notification.read_at).map((notification) => notification.notification_id)
      : [];
    if (unreadInOpenChat.length > 0) {
      await api("/api/v1/notifications", {
        method: "PATCH",
        body: JSON.stringify({ ids: unreadInOpenChat }),
      });
    }
    const openedAt = unreadInOpenChat.length ? new Date().toISOString() : "";
    setNotifications(result.notifications.map((notification) => unreadInOpenChat.includes(notification.notification_id)
      ? { ...notification, read_at: notification.read_at ?? openedAt }
      : notification));
  }, [selectedId]);

  const refreshFollowRequests = useCallback(async () => {
    try {
      const result = await api<{ requests: FollowRequestRow[]; followingIds: string[] }>("/api/v1/follow-requests");
      setFollowRequests(result.requests);
      setFollowingUserIds(result.followingIds);
      setFollowFeatureAvailable(true);
      setFollowError("");
    } catch {
      setFollowFeatureAvailable(false);
      setFollowError("Follow requests are not available on this server yet.");
    }
  }, []);

  useEffect(() => {
    if (panel !== "people" && panel !== "requests") return;
    const refreshTimer = window.setTimeout(() => void refreshFollowRequests(), 0);
    if (panel !== "requests") return;
    const timer = window.setInterval(() => void refreshFollowRequests(), 30_000);
    return () => {
      window.clearTimeout(refreshTimer);
      window.clearInterval(timer);
    };
  }, [panel, refreshFollowRequests]);

  const refreshWorkspace = useCallback(async () => {
    const [profileResult, contactsResult, requestsResult, conversationsResult, emojiResult, storiesResult, notificationsResult] = await Promise.allSettled([
      api<{ profile: ProfileView }>("/api/v1/profile"),
      api<{ contacts: Contact[] }>("/api/v1/contacts"),
      api<{ requests: ContactRequest[] }>("/api/v1/contact-requests"),
      api<{ conversations: ConversationSummary[] }>("/api/v1/conversations"),
      api<{ emojis: CustomEmoji[] }>("/api/v1/custom-emojis"),
      api<{ stories: UserStory[] }>("/api/v1/stories"),
      api<{ notifications: Notification[] }>("/api/v1/notifications"),
    ]);

    if (profileResult.status === "fulfilled") {
      setProfile(profileResult.value.profile);
    } else if (profileResult.reason instanceof ApiError && profileResult.reason.status === 404) {
      setProfile(null);
    } else {
      throw profileResult.reason;
    }
    if (contactsResult.status === "rejected") throw contactsResult.reason;
    if (requestsResult.status === "rejected") throw requestsResult.reason;
    if (conversationsResult.status === "rejected") throw conversationsResult.reason;
    if (emojiResult.status === "rejected") throw emojiResult.reason;
    if (storiesResult.status === "rejected") throw storiesResult.reason;
    setContacts(contactsResult.value.contacts);
    setRequests(requestsResult.value.requests);
    setConversations(conversationsResult.value.conversations);
    setCustomEmojis(emojiResult.value.emojis);
    setStories(storiesResult.value.stories);
    if (notificationsResult.status === "fulfilled") {
      setNotifications(notificationsResult.value.notifications);
    }
  }, []);

  const loadMessages = useCallback(async (conversationId: string) => {
    const result = await api<{ messages: Message[] }>(
      `/api/v1/conversations/${conversationId}/messages`,
    );
    setMessages(result.messages);
    setMessageConversationId(conversationId);
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let alive = true;
    void (async () => {
      try {
        const { data, error: authError } = await createSupabaseBrowserClient().auth.getUser();
        if (!alive) return;
        if (authError || !data.user) {
          router.replace("/login");
          return;
        }
        setUser(data.user);
        try {
          await refreshWorkspace();
        } catch (loadError) {
          if (loadError instanceof ApiError && loadError.status === 401) {
            router.replace("/login");
            return;
          }
          setError(loadError instanceof Error ? loadError.message : "We could not load your inbox.");
        } finally {
          if (alive) setLoading(false);
        }
      } catch (loadError) {
        if (alive) {
          setError(loadError instanceof Error ? loadError.message : "We could not open your account.");
          setLoading(false);
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [refreshWorkspace, router, supabaseConfigured]);

  useEffect(() => {
    if (query.trim().replace(/^@/, "").length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchBusy(true);
      try {
        const result = await api<{ profiles: SearchProfile[] }>(
          `/api/v1/profile/search?q=${encodeURIComponent(query.trim())}`,
        );
        if (!cancelled) setSearchResults(result.profiles);
      } catch (searchError) {
        if (!cancelled) setError(searchError instanceof Error ? searchError.message : "Search is unavailable.");
      } finally {
        if (!cancelled) setSearchBusy(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    if (!selectedId) return;
    let alive = true;
    queueMicrotask(() => {
      if (!alive) return;
      void loadMessages(selectedId)
        .then(async () => {
          const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
          if (alive) setConversations(refreshed.conversations);
        })
        .catch((loadError) => {
          if (alive) setError(loadError instanceof Error ? loadError.message : "Could not load messages.");
        })
        .finally(() => {
          if (alive) setLoadingConversationId((current) => current === selectedId ? "" : current);
        });
    });

    let supabase: ReturnType<typeof createSupabaseBrowserClient>;
    try {
      supabase = createSupabaseBrowserClient();
    } catch {
      return () => { alive = false; };
    }
    const refreshMessages = () => {
      if (!alive) return;
      void loadMessages(selectedId);
      void api<{ conversations: ConversationSummary[] }>("/api/v1/conversations")
        .then((result) => setConversations(result.conversations))
        .catch(() => undefined);
    };
    const refreshReactions = () => {
      if (alive) void loadMessages(selectedId);
    };
    const channel = supabase
      .channel(`conversation:${selectedId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${selectedId}` },
        refreshMessages,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `conversation_id=eq.${selectedId}` },
        refreshMessages,
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "messages", filter: `conversation_id=eq.${selectedId}` },
        refreshMessages,
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "message_reactions", filter: `conversation_id=eq.${selectedId}` },
        refreshReactions,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "message_reactions", filter: `conversation_id=eq.${selectedId}` },
        refreshReactions,
      )
      .subscribe();
    return () => {
      alive = false;
      void supabase.removeChannel(channel);
    };
  }, [loadMessages, selectedId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lastMessageId, selectedId]);

  useEffect(() => {
    const updateNow = () => setNow(Date.now());
    updateNow();
    const timer = window.setInterval(updateNow, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    void api<{ visibility: StoryVisibility }>("/api/v1/stories/privacy")
      .then((result) => {
        if (!active) return;
        setStoryVisibility(result.visibility);
        setStoryPrivacyError("");
      })
      .catch((privacyError) => {
        if (!active) return;
        setStoryPrivacyError(privacyError instanceof Error ? privacyError.message : "Status privacy settings are unavailable.");
      });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => {
      void api<{ stories: UserStory[] }>("/api/v1/stories")
        .then((result) => setStories(result.stories))
        .catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const sessionKey = "chatterbox:presence-session-id";
    let sessionId = window.sessionStorage.getItem(sessionKey);
    if (!sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
      sessionId = crypto.randomUUID();
      window.sessionStorage.setItem(sessionKey, sessionId);
    }
    presenceSessionIdRef.current = sessionId;
    const updatePresence = (active: boolean, keepalive = false) => {
      const body = JSON.stringify({ sessionId, active });
      void fetch("/api/v1/presence", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive,
      }).catch(() => undefined);
    };
    const refreshPresence = () => updatePresence(document.visibilityState === "visible" && document.hasFocus());
    const markInactive = () => updatePresence(false, true);
    refreshPresence();
    const timer = window.setInterval(refreshPresence, 30_000);
    document.addEventListener("visibilitychange", refreshPresence);
    window.addEventListener("focus", refreshPresence);
    window.addEventListener("blur", markInactive);
    window.addEventListener("pagehide", markInactive);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshPresence);
      window.removeEventListener("focus", refreshPresence);
      window.removeEventListener("blur", markInactive);
      window.removeEventListener("pagehide", markInactive);
      markInactive();
      presenceSessionIdRef.current = "";
    };
  }, [user]);

  useEffect(() => {
    if (!selectedId || !user) return;
    let active = true;
    const refreshPresence = () => {
      if (document.visibilityState !== "visible") return;
      void api<{ presence: PresenceEntry[] }>(`/api/v1/conversations/${selectedId}/presence`)
        .then((result) => {
          if (!active) return;
          setPresenceByUserId(Object.fromEntries(result.presence.map((entry) => [entry.user_id, entry])));
        })
        .catch(() => undefined);
    };
    refreshPresence();
    const timer = window.setInterval(refreshPresence, 20_000);
    window.addEventListener("focus", refreshPresence);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshPresence);
    };
  }, [selectedId, user]);

  useEffect(() => {
    if (!openedViewOnceContent) return;
    const clearOnHide = () => {
      if (document.visibilityState !== "visible") setOpenedViewOnceContent(null);
    };
    document.addEventListener("visibilitychange", clearOnHide);
    return () => document.removeEventListener("visibilitychange", clearOnHide);
  }, [openedViewOnceContent]);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    const refresh = () => {
      if (alive && document.visibilityState === "visible") {
        void refreshNotifications().catch(() => undefined);
      }
    };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    let supabase: ReturnType<typeof createSupabaseBrowserClient>;
    try {
      supabase = createSupabaseBrowserClient();
    } catch {
      return () => {
        alive = false;
        window.clearInterval(timer);
        window.removeEventListener("focus", refresh);
      };
    }
    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "user_notifications", filter: `recipient_id=eq.${user.id}` },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "user_notifications", filter: `recipient_id=eq.${user.id}` },
        refresh,
      )
      .subscribe();
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      void supabase.removeChannel(channel);
    };
  }, [refreshNotifications, user]);

  const selectedConversation = useMemo(
    () => conversations.find((conversation) => conversation.conversation_id === selectedId) ?? null,
    [conversations, selectedId],
  );
  const selectedPresence = selectedConversation?.other_user_id
    ? presenceByUserId[selectedConversation.other_user_id]
    : undefined;
  const sharedContactProfileMessage = profileDetailsUserId
    ? messages.find((message) => message.message_kind === "contact" && message.metadata?.contactId === profileDetailsUserId)
    : undefined;
  const isViewingConversationContact = selectedConversation?.other_user_id === profileDetailsUserId;

  useEffect(() => {
    if (!selectedId || !user) {
      queueMicrotask(() => setTypingUserIds([]));
      return;
    }
    let active = true;
    let loadingTyping = false;
    const refreshTyping = async () => {
      if (loadingTyping) return;
      loadingTyping = true;
      try {
        const result = await api<{ typing: Array<{ user_id: string }> }>(`/api/v1/conversations/${selectedId}/typing`);
        if (active) setTypingUserIds(result.typing.map((entry) => entry.user_id));
      } catch {
        if (active) setTypingUserIds([]);
      } finally {
        loadingTyping = false;
      }
    };
    void refreshTyping();
    const timer = window.setInterval(() => void refreshTyping(), 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
      queueMicrotask(() => setTypingUserIds([]));
      void api(`/api/v1/conversations/${selectedId}/typing`, {
        method: "POST",
        body: JSON.stringify({ typing: false }),
      }).catch(() => undefined);
    };
  }, [selectedId, user]);

  const typingLabel = typingUserIds.length > 0
    ? selectedConversation?.conversation_type === "direct"
      ? `${selectedConversation.other_display_name ?? "Contact"} is typing…`
      : "Someone is typing…"
    : selectedPresence?.presence_status === "online"
      ? "Active now"
      : selectedPresence?.presence_status === "offline"
        ? selectedPresence.last_seen_at
          ? `Last seen ${new Date(selectedPresence.last_seen_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
          : "Offline"
        : selectedPresence?.presence_status === "hidden"
          ? "Status hidden"
          : selectedConversation?.other_chatter_tag ? `@${selectedConversation.other_chatter_tag}` : "Direct conversation";

  const conversationControls = conversationControlsState?.conversationId === selectedId
    ? conversationControlsState.controls
    : selectedConversation
      ? {
          muted: selectedConversation.muted_until === "infinity" || Boolean(now !== null && selectedConversation.muted_until && Date.parse(selectedConversation.muted_until) > now),
          archived: Boolean(selectedConversation.archived_at),
          clearedAt: selectedConversation.cleared_at ?? null,
          messageExpirySeconds: selectedConversation.message_expiry_seconds ?? null,
          incognitoMode: selectedConversation.incognito_mode ?? false,
        }
      : { muted: false, archived: false, clearedAt: null, messageExpirySeconds: null, incognitoMode: false };
  const sensitiveScreen = conversationControls.incognitoMode || Boolean(openedViewOnceContent);
  const watermarkLabel = `Chatterbox · ${profile?.chatter_tag ? `@${profile.chatter_tag}` : profile?.display_name ?? "Member"} · ${now === null ? "Private chat" : new Date(now).toLocaleString()}`;

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setNativeScreenProtectionAvailable(Boolean(window.ChatterboxAndroid?.supportsSecureWindow()));
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const bridge = window.ChatterboxAndroid;
    if (!bridge) return;
    bridge.setSensitiveScreen(sensitiveScreen);
  }, [sensitiveScreen]);

  useEffect(() => () => {
    window.ChatterboxAndroid?.setSensitiveScreen(false);
  }, []);

  useEffect(() => {
    if (!sensitiveScreen) return;
    const obscure = () => setSensitiveScreenObscured(true);
    const syncVisibility = () => {
      setSensitiveScreenObscured(document.visibilityState !== "visible" || !document.hasFocus());
    };
    window.addEventListener("blur", obscure);
    window.addEventListener("focus", syncVisibility);
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      window.removeEventListener("blur", obscure);
      window.removeEventListener("focus", syncVisibility);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, [sensitiveScreen]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    void api<ConversationControls>(`/api/v1/conversations/${selectedId}/controls`)
      .then((controls) => {
        if (!active) return;
        setConversationControlsState({ conversationId: selectedId, controls });
        setConversationControlsError("");
      })
      .catch((controlsError) => {
        if (!active) return;
        setConversationControlsState(null);
        setConversationControlsError(controlsError instanceof Error ? controlsError.message : "Chat controls are unavailable.");
      });
    return () => { active = false; };
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || conversationControlsState?.conversationId !== selectedId || !conversationControlsState.controls.incognitoMode) return;
    const conversationId = selectedId;
    const eraseOnExit = () => {
      void fetch(`/api/v1/conversations/${conversationId}/incognito-exit`, {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
      }).catch(() => undefined);
    };
    window.addEventListener("pagehide", eraseOnExit);
    return () => window.removeEventListener("pagehide", eraseOnExit);
  }, [conversationControlsState, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    let supabase: ReturnType<typeof createSupabaseBrowserClient>;
    try {
      supabase = createSupabaseBrowserClient();
    } catch {
      return;
    }
    const refreshConversations = () => {
      void api<{ conversations: ConversationSummary[] }>("/api/v1/conversations")
        .then((result) => { if (active) setConversations(result.conversations); })
        .catch(() => undefined);
    };
    const refreshMembers = () => {
      if (chatSettingsOpen && selectedConversation?.conversation_type === "group") {
        void api<{ members: GroupMember[] }>(`/api/v1/conversations/${selectedId}/members`)
          .then((result) => { if (active) setGroupMembers(result.members); })
          .catch(() => undefined);
      }
    };
    const channel = supabase
      .channel(`conversation-settings:${selectedId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversations", filter: `id=eq.${selectedId}` },
        refreshConversations,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversation_members", filter: `conversation_id=eq.${selectedId}` },
        () => { refreshConversations(); refreshMembers(); },
      )
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [chatSettingsOpen, selectedConversation?.conversation_type, selectedId]);

  const visibleConversations = useMemo(() => {
    const normalizedSearch = chatSearch.trim().toLocaleLowerCase();
    return conversations.filter((conversation) => {
      const archived = Boolean(conversation.archived_at);
      const name = conversation.title ?? conversation.other_display_name ?? "Conversation";
      const matchesSearch = !normalizedSearch || name.toLocaleLowerCase().includes(normalizedSearch) ||
        (conversation.last_message_body ?? "").toLocaleLowerCase().includes(normalizedSearch);
      const matchesArchive = chatFilter === "archived" ? archived : !archived;
      const matchesFilter = chatFilter === "archived" || chatFilter === "all" ||
        (chatFilter === "unread" && conversation.unread_count > 0) ||
        (chatFilter === "groups" && conversation.conversation_type === "group");
      return matchesSearch && matchesArchive && matchesFilter;
    });
  }, [chatFilter, chatSearch, conversations]);

  useEffect(() => {
    if (!selectedId || !user?.id) return;
    let active = true;
    const userId = user.id;
    const conversationId = selectedId;
    const storedAppearance = readStoredChatAppearance(userId, conversationId);
    if (storedAppearance) {
      queueMicrotask(() => {
        if (!active) return;
        setChatAppearanceState({ conversationId, appearance: storedAppearance });
        setAppearancePersistenceState({ conversationId, localOnly: true });
      });
    }
    void api<{ preferences: ChatAppearance }>(`/api/v1/conversations/${selectedId}/preferences`)
      .then(async (result) => {
        if (!active) return;
        if (storedAppearance) {
          try {
            const synced = await api<{ preferences: ChatAppearance }>(`/api/v1/conversations/${conversationId}/preferences`, {
              method: "PATCH",
              body: JSON.stringify({ accentColor: storedAppearance.accent_color, background: storedAppearance.background }),
            });
            if (!active) return;
            clearStoredChatAppearance(userId, conversationId);
            setChatAppearanceState({ conversationId, appearance: synced.preferences });
            setAppearancePersistenceState({ conversationId, localOnly: false });
          } catch (syncError) {
            if (!active) return;
            if (syncError instanceof ApiError && syncError.status !== 503) {
              setError(syncError.message);
              return;
            }
            setChatAppearanceState({ conversationId, appearance: storedAppearance });
            setAppearancePersistenceState({ conversationId, localOnly: true });
          }
          return;
        }
        setChatAppearanceState({ conversationId, appearance: result.preferences });
        setAppearancePersistenceState({ conversationId, localOnly: false });
      })
      .catch((appearanceError) => {
        if (!active) return;
        if (appearanceError instanceof ApiError && appearanceError.status !== 503) {
          setError(appearanceError.message);
          return;
        }
        setChatAppearanceState({ conversationId, appearance: storedAppearance ?? defaultChatAppearance });
        setAppearancePersistenceState({ conversationId, localOnly: true });
      });
    return () => { active = false; };
  }, [selectedId, user?.id]);

  const chatAppearance = chatAppearanceState?.conversationId === selectedId
    ? chatAppearanceState.appearance
    : defaultChatAppearance;

  const activeStories = useMemo(
    () => stories.filter((story) => now === null || Date.parse(story.expires_at) > now),
    [stories, now],
  );
  const storyGroups = useMemo(() => {
    const grouped = new Map<string, UserStory[]>();
    for (const story of activeStories) {
      grouped.set(story.user_id, [...(grouped.get(story.user_id) ?? []), story]);
    }
    return Array.from(grouped, ([userId, userStories]) => ({
      userId,
      stories: userStories.sort((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at)),
    }));
  }, [activeStories]);
  const viewingGroup = storyGroups.find((group) => group.userId === storyViewerUserId);
  const viewingStory = viewingGroup?.stories[storyViewerIndex] ?? null;
  const viewingStoryId = viewingStory?.id;
  const viewingStoryOwnerId = viewingStory?.user_id;
  const viewingStoryAlreadyViewed = viewingStory?.viewed_by_me;
  const currentUserId = user?.id;
  const storyViewersOpen = viewingStoryId !== undefined && storyViewersOpenForId === viewingStoryId;
  const viewingContact = contacts.find((contact) => contact.user_id === storyViewerUserId);
  const viewingAuthorName = storyViewerUserId === user?.id
    ? profile?.display_name ?? "Your status"
    : viewingStory?.author_display_name ?? viewingContact?.display_name ?? "Chatterbox member";
  const storyVisibilityDescription = storyVisibilityOptions.find((item) => item.value === storyVisibility)?.description ?? "Only your accepted contacts can see your statuses.";
  const ownStories = storyGroups.find((group) => group.userId === user?.id)?.stories ?? [];

  useEffect(() => {
    if (!viewingStoryId || !currentUserId || viewingStoryOwnerId === currentUserId || viewingStoryAlreadyViewed) return;
    let active = true;
    void api(`/api/v1/stories/${viewingStoryId}/views`, { method: "POST" })
      .then(() => {
        if (!active) return;
        setStories((current) => current.map((story) =>
          story.id === viewingStoryId ? { ...story, viewed_by_me: true } : story,
        ));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [currentUserId, viewingStoryAlreadyViewed, viewingStoryId, viewingStoryOwnerId]);

  const incomingRequests = requests.filter((request) => request.to_user_id === user?.id);
  const unreadNotificationCount = notifications.filter((notification) => !notification.read_at).length;
  const visibleNotifications = notifications.filter((notification) => {
    if (notificationFilter === "messages") return notification.notification_type === "message" || notification.notification_type === "story_reply";
    if (notificationFilter === "requests") return notification.notification_type === "contact_request";
    if (notificationFilter === "statuses") return notification.notification_type === "story_reaction";
    return true;
  });
  const outgoingIds = new Set(requests.filter((request) => request.from_user_id === user?.id).map((request) => request.to_user_id));
  const visibleSearchResults = query.trim().replace(/^@/, "").length >= 2 ? searchResults : [];
  const visibleMessages = messageConversationId === selectedId
    ? messages.filter((message) => !message.expires_at || now === null || Date.parse(message.expires_at) > now)
    : [];
  const hasExpiredMessages = messageConversationId === selectedId && messages.some((message) => Boolean(message.expires_at && now !== null && Date.parse(message.expires_at) <= now));
  useEffect(() => {
    if (!selectedId || !hasExpiredMessages) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void loadMessages(selectedId)
        .then(async () => {
          if (!active) return;
          const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
          if (active) setConversations(refreshed.conversations);
        })
        .catch(() => undefined);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [hasExpiredMessages, loadMessages, selectedId]);
  const messageLoading = selectedId !== "" && loadingConversationId === selectedId;
  const replyTarget = replyTargetId
    ? visibleMessages.find((message) => message.id === replyTargetId && !message.deleted_at) ?? null
    : null;
  const storyReplyTarget = stories.find((story) => story.id === storyReplyTargetId) ?? null;
  const storyReplyContact = storyReplyTarget
    ? contacts.find((contact) => contact.user_id === storyReplyTarget.user_id)
    : null;

  function selectConversation(conversationId: string) {
    const relatedUnread = conversationId
      ? notifications.filter((notification) => notification.conversation_id === conversationId && !notification.read_at).map((notification) => notification.notification_id)
      : [];
    if (relatedUnread.length) {
      void markNotificationsRead(relatedUnread).catch((notificationError) => {
        setError(notificationError instanceof Error ? notificationError.message : "We could not update that notification.");
      });
    }
    const nextConversation = conversations.find((conversation) => conversation.conversation_id === conversationId);
    const nextIncognitoMode = conversationControlsState?.conversationId === conversationId
      ? conversationControlsState.controls.incognitoMode
      : Boolean(nextConversation?.incognito_mode);
    window.ChatterboxAndroid?.setSensitiveScreen(nextIncognitoMode);
    const previousConversation = conversations.find((conversation) => conversation.conversation_id === selectedId);
    if (
      selectedId && selectedId !== conversationId &&
      (conversationControlsState?.conversationId === selectedId
        ? conversationControlsState.controls.incognitoMode
        : previousConversation?.incognito_mode)
    ) {
      void api(`/api/v1/conversations/${selectedId}/incognito-exit`, { method: "POST" })
        .catch((exitError) => setError(exitError instanceof Error ? exitError.message : "Incognito messages could not be erased."));
    }
    setMessages([]);
    setMessageConversationId("");
    setLoadingConversationId(conversationId);
    setChatSettingsOpen(false);
    setProfileDetailsUserId("");
    setGroupMembers([]);
    setConversationControlsError("");
    setEditingMessageId("");
    setEditDraft("");
    setReplyTargetId("");
    setStoryReplyTargetId("");
    setOpenedViewOnceContent(null);
    setViewOnceMode(false);
    setPresenceByUserId({});
    setSensitiveScreenObscured(false);
    setSelectedId(conversationId);
  }

  async function openChatSettings() {
    if (!selectedConversation) return;
    setError("");
    setChatSettingsError("");
    setChatSettingsOpen(true);
    if (selectedConversation.conversation_type !== "group") return;
    try {
      const result = await api<{ members: GroupMember[] }>(
        `/api/v1/conversations/${selectedConversation.conversation_id}/members`,
      );
      setGroupMembers(result.members);
    } catch (membersError) {
      setChatSettingsError(membersError instanceof Error ? membersError.message : "Could not load group members.");
    }
  }

  async function saveChatAppearance(next: ChatAppearance) {
    if (!selectedId || !user?.id) return;
    const conversationId = selectedId;
    const userId = user.id;
    storeChatAppearance(userId, conversationId, next);
    setChatAppearanceState({ conversationId, appearance: next });
    try {
      const result = await api<{ preferences: ChatAppearance }>(`/api/v1/conversations/${conversationId}/preferences`, {
        method: "PATCH",
        body: JSON.stringify({ accentColor: next.accent_color, background: next.background }),
      });
      clearStoredChatAppearance(userId, conversationId);
      setChatAppearanceState({ conversationId, appearance: result.preferences });
      setAppearancePersistenceState({ conversationId, localOnly: false });
    } catch (saveError) {
      if (saveError instanceof ApiError && saveError.status !== 503) throw saveError;
      setAppearancePersistenceState({ conversationId, localOnly: true });
    }
  }

  async function saveConversationBehavior(messageExpirySeconds: number | null, incognitoMode: boolean) {
    if (!selectedId) return;
    await api(`/api/v1/conversations/${selectedId}/controls`, {
      method: "PATCH",
      body: JSON.stringify({ action: "behavior", messageExpirySeconds, incognitoMode }),
    });
    window.ChatterboxAndroid?.setSensitiveScreen(incognitoMode || Boolean(openedViewOnceContent));
    setConversationControlsState((current) => ({
      conversationId: selectedId,
      controls: {
        ...(current?.conversationId === selectedId ? current.controls : conversationControls),
        messageExpirySeconds,
        incognitoMode,
      },
    }));
    setConversationControlsError("");
    setSensitiveScreenObscured(false);
  }

  async function setConversationMuted(muted: boolean) {
    if (!selectedId) return;
    await api(`/api/v1/conversations/${selectedId}/controls`, {
      method: "PATCH",
      body: JSON.stringify({ action: "mute", muted }),
    });
    setConversationControlsState((current) => ({
      conversationId: selectedId,
      controls: { ...(current?.conversationId === selectedId ? current.controls : conversationControls), muted },
    }));
  }

  async function clearConversationChat() {
    if (!selectedId) return;
    const conversationId = selectedId;
    await api(`/api/v1/conversations/${conversationId}/controls`, {
      method: "PATCH",
      body: JSON.stringify({ action: "clear" }),
    });
    setMessages([]);
    setMessageConversationId(conversationId);
    setConversationControlsState((current) => current?.conversationId === conversationId
      ? { conversationId, controls: { ...current.controls, clearedAt: new Date().toISOString() } }
      : current);
    const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
    setConversations(refreshed.conversations);
  }

  async function archiveConversationChat(archived = true) {
    if (!selectedId) return;
    const conversationId = selectedId;
    await api(`/api/v1/conversations/${conversationId}/controls`, {
      method: "PATCH",
      body: JSON.stringify({ action: "archive", archived }),
    });
    setChatSettingsOpen(false);
    if (archived) selectConversation("");
    const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
    setConversations(refreshed.conversations);
  }

  async function toggleConversationArchive(conversation: ConversationSummary) {
    const archived = !conversation.archived_at;
    await api(`/api/v1/conversations/${conversation.conversation_id}/controls`, {
      method: "PATCH",
      body: JSON.stringify({ action: "archive", archived }),
    });
    setConversations((current) => current.map((item) => item.conversation_id === conversation.conversation_id
      ? { ...item, archived_at: archived ? new Date().toISOString() : null }
      : item));
    if (archived && selectedId === conversation.conversation_id) selectConversation("");
  }

  async function saveGroupTitle(title: string) {
    if (!selectedId) return;
    const result = await api<{ title: string }>(`/api/v1/conversations/${selectedId}/settings`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    });
    setConversations((current) => current.map((conversation) => conversation.conversation_id === selectedId
      ? { ...conversation, title: result.title }
      : conversation));
  }

  async function refreshGroupMembers(conversationId = selectedId) {
    if (!conversationId) return;
    const result = await api<{ members: GroupMember[] }>(`/api/v1/conversations/${conversationId}/members`);
    setGroupMembers(result.members);
  }

  async function addGroupMembers(memberIds: string[]) {
    if (!selectedId) return;
    await api(`/api/v1/conversations/${selectedId}/members`, {
      method: "POST",
      body: JSON.stringify({ memberIds }),
    });
    await refreshGroupMembers();
    const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
    setConversations(refreshed.conversations);
  }

  async function setGroupMemberRole(userId: string, role: "admin" | "member") {
    if (!selectedId) return;
    await api(`/api/v1/conversations/${selectedId}/members/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    });
    await refreshGroupMembers();
  }

  async function removeGroupMember(userId: string) {
    if (!selectedId) return;
    await api(`/api/v1/conversations/${selectedId}/members/${userId}`, { method: "DELETE" });
    await refreshGroupMembers();
    const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
    setConversations(refreshed.conversations);
  }

  async function leaveGroup() {
    if (!selectedId) return;
    await api(`/api/v1/conversations/${selectedId}/leave`, { method: "POST" });
    setChatSettingsOpen(false);
    selectConversation("");
    await refreshWorkspace();
  }

  async function markNotificationsRead(ids: string[] | null) {
    await api("/api/v1/notifications", {
      method: "PATCH",
      body: JSON.stringify(ids ? { ids } : { all: true }),
    });
    setNotifications((current) => current.map((item) =>
      (ids === null || ids.includes(item.notification_id)) && !item.read_at
        ? { ...item, read_at: new Date().toISOString() }
        : item,
    ));
  }

  async function openNotification(notification: Notification) {
    try {
      if (!notification.read_at) await markNotificationsRead([notification.notification_id]);
    } catch (notificationError) {
      setError(notificationError instanceof Error ? notificationError.message : "We could not update that notification.");
    }

    if (notification.notification_type === "contact_request") {
      setPanel("requests");
      return;
    }
    if ((notification.notification_type === "message" || notification.notification_type === "story_reply") && notification.conversation_id) {
      setPanel("chats");
      selectConversation(notification.conversation_id);
      return;
    }
    if (notification.notification_type === "story_reaction" && notification.story_id && user) {
      setPanel("statuses");
      const ownGroup = storyGroups.find((group) => group.userId === user.id);
      const storyIndex = ownGroup?.stories.findIndex((story) => story.id === notification.story_id) ?? -1;
      if (ownGroup && storyIndex >= 0) {
        setStoryViewerUserId(user.id);
        setStoryViewerIndex(storyIndex);
      } else {
        setError("That status has expired.");
      }
    }
  }

  async function saveProfile(
    displayName: string,
    chatterTag: string,
    about = profile?.about ?? "",
    photo: File | null = null,
    removePhoto = false,
    links: string[] = profile?.links ?? [],
  ): Promise<boolean> {
    setBusy(true);
    setProfileError("");
    let uploadedPath: string | null = null;
    let supabaseClient: ReturnType<typeof createSupabaseBrowserClient> | null = null;
    try {
      let avatarPath: string | null | undefined;
      if (photo || removePhoto) {
        supabaseClient = createSupabaseBrowserClient();
        if (photo) {
          if (!user) throw new Error("Sign in again before changing your profile photo.");
          const extensionByType: Record<string, string> = {
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp",
            "image/avif": "avif",
          };
          const extension = extensionByType[photo.type];
          if (!extension || photo.size > 10 * 1024 * 1024) {
            throw new Error("Choose a supported image up to 10 MB.");
          }
          uploadedPath = `${user.id}/${crypto.randomUUID()}.${extension}`;
          const { error: uploadError } = await supabaseClient.storage
            .from("profile-photos")
            .upload(uploadedPath, photo, {
              cacheControl: "3600",
              contentType: photo.type,
              upsert: false,
            });
          if (uploadError) throw new Error("We could not upload that photo. Please try again.");
          avatarPath = uploadedPath;
        } else {
          avatarPath = null;
        }
      }

      const result = await api<{ profile: ProfileView }>("/api/v1/profile", {
        method: "PATCH",
        body: JSON.stringify({
          displayName,
          chatterTag,
          about,
          links,
          ...(avatarPath !== undefined ? { avatarPath } : {}),
        }),
      });
      setProfile(result.profile);
      const oldPath = profile?.avatar_path;
      if (oldPath && oldPath !== result.profile.avatar_path) {
        supabaseClient ??= createSupabaseBrowserClient();
        try {
          await supabaseClient.storage.from("profile-photos").remove([oldPath]);
        } catch {
          // The saved profile remains valid if old-photo cleanup needs retrying.
        }
      }
      uploadedPath = null;
      return true;
    } catch (saveError) {
      if (uploadedPath && supabaseClient) {
        await supabaseClient.storage.from("profile-photos").remove([uploadedPath]);
      }
      setProfileError(saveError instanceof Error ? saveError.message : "We could not save your profile.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function chooseAttachment(file: File | undefined) {
    if (!file) return;
    setError("");
    if (file.size > 10 * 1024 * 1024) {
      setError("Attachments must be 10 MB or smaller.");
      return;
    }
    if (file.name.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[\\/]/g, "").trim().length > 200) {
      setError("That file name is too long. Rename it and try again.");
      return;
    }
    setAttachmentFile(file);
  }

  async function createConversationEvent(event: {
    title: string;
    description: string;
    location: string;
    startsAt: string;
  }): Promise<boolean> {
    if (!selectedId) return false;
    setBusy(true);
    setEventError("");
    try {
      await api(`/api/v1/conversations/${selectedId}/events`, {
        method: "POST",
        body: JSON.stringify({
          ...event,
          startsAt: new Date(event.startsAt).toISOString(),
          clientMessageId: crypto.randomUUID(),
        }),
      });
      await loadMessages(selectedId);
      const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
      setConversations(refreshed.conversations);
      return true;
    } catch (eventError) {
      setEventError(eventError instanceof Error ? eventError.message : "We could not create that event.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function createCustomEmoji(name: string, image: File): Promise<boolean> {
    if (!user) return false;
    setBusy(true);
    setEmojiError("");
    let uploadedPath: string | null = null;
    let supabaseClient: ReturnType<typeof createSupabaseBrowserClient> | null = null;
    try {
      if (image.size > 512 * 1024 || !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(image.type)) {
        throw new Error("Choose a supported image no larger than 512 KB.");
      }
      supabaseClient = createSupabaseBrowserClient();
      uploadedPath = `${user.id}/${crypto.randomUUID()}`;
      const { error: uploadError } = await supabaseClient.storage
        .from("custom-emojis")
        .upload(uploadedPath, image, {
          cacheControl: "3600",
          contentType: image.type,
          upsert: false,
        });
      if (uploadError) throw new Error("We could not upload that emoji image.");

      const result = await api<{ emoji: CustomEmoji }>("/api/v1/custom-emojis", {
        method: "POST",
        body: JSON.stringify({ name, imagePath: uploadedPath, mimeType: image.type, fileSize: image.size }),
      });
      setCustomEmojis((current) => [result.emoji, ...current.filter((emoji) => emoji.id !== result.emoji.id)].slice(0, 200));
      uploadedPath = null;
      return true;
    } catch (saveError) {
      if (uploadedPath && supabaseClient) {
        await supabaseClient.storage.from("custom-emojis").remove([uploadedPath]);
      }
      setEmojiError(saveError instanceof Error ? saveError.message : "We could not create that emoji.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function sendContactRequest(profileId: string) {
    setBusy(true);
    setError("");
    try {
      await api("/api/v1/contacts", {
        method: "POST",
        body: JSON.stringify({ toUserId: profileId }),
      });
      setSearchResults((current) => current.filter((person) => person.id !== profileId));
      await refreshWorkspace();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "We could not send that request.");
    } finally {
      setBusy(false);
    }
  }

  async function updateProfileFollow(person: SearchProfile) {
    if (!followFeatureAvailable || busy) return;
    const incomingRequest = followRequests.find((request) =>
      request.direction === "incoming" && request.from_user_id === person.id,
    );
    const outgoingRequest = followRequests.find((request) =>
      request.direction === "outgoing" && request.to_user_id === person.id,
    );
    const following = followingUserIds.includes(person.id);
    setBusy(true);
    setFollowError("");
    try {
      if (incomingRequest) {
        await api("/api/v1/follow-requests", {
          method: "PATCH",
          body: JSON.stringify({ requestId: incomingRequest.request_id, action: "accepted" }),
        });
      } else {
        await api(`/api/v1/profiles/${person.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            action: following ? "unfollow" : outgoingRequest ? "cancel" : "request",
            chatterTag: person.chatter_tag,
          }),
        });
      }
      await refreshFollowRequests();
    } catch (followActionError) {
      setFollowError(followActionError instanceof Error ? followActionError.message : "We could not update that follow request.");
    } finally {
      setBusy(false);
    }
  }

  async function decideRequest(requestId: string, action: "accepted" | "declined") {
    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/contact-requests/${requestId}`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      });
      await refreshWorkspace();
    } catch (decisionError) {
      setError(decisionError instanceof Error ? decisionError.message : "We could not update that request.");
    } finally {
      setBusy(false);
    }
  }

  async function decideFollowRequest(requestId: string, action: "accepted" | "declined") {
    setBusy(true);
    setFollowError("");
    try {
      await api("/api/v1/follow-requests", {
        method: "PATCH",
        body: JSON.stringify({ requestId, action }),
      });
      await refreshFollowRequests();
    } catch (followError) {
      setFollowError(followError instanceof Error ? followError.message : "We could not update that follow request.");
    } finally {
      setBusy(false);
    }
  }

  async function openConversation(contact: Contact, storyReply?: UserStory) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ conversationId: string }>("/api/v1/conversations", {
        method: "POST",
        body: JSON.stringify({ otherUserId: contact.user_id }),
      });
      selectConversation(result.conversationId);
      if (storyReply) {
        setStoryReplyTargetId(storyReply.id);
        setDraft(`Replying to @${contact.chatter_tag ?? contact.display_name}'s status: `);
      }
      setPanel("chats");
      await refreshWorkspace();
    } catch (conversationError) {
      setError(conversationError instanceof Error ? conversationError.message : "We could not open that chat.");
    } finally {
      setBusy(false);
    }
  }

  async function openStoryComposer() {
    setStoryError("");
    setStoryFile(null);
    setStoryCaption("");
    setStoryAudienceMode("everyone");
    setStoryRecipientIds([]);
    setStoryFollowers([]);
    setStoryFollowersLoaded(false);
    setStoryComposerOpen(true);
    if (!user) return;
    try {
      const followers: Contact[] = [];
      let offset = 0;
      let hasMore = true;
      while (hasMore && followers.length < 200) {
        const page = await api<{ connections: Array<{ user_id: string; display_name: string; chatter_tag: string | null; avatar_path: string | null; avatar_url?: string | null }>; hasMore: boolean }>(
          `/api/v1/profiles/${user.id}/connections?type=followers&offset=${offset}`,
        );
        followers.push(...page.connections.slice(0, 200 - followers.length).map((person) => ({ ...person, avatar_url: person.avatar_url ?? null })));
        hasMore = page.hasMore;
        offset += page.connections.length;
      }
      setStoryFollowers(followers);
      setStoryFollowersLoaded(true);
    } catch (loadError) {
      setStoryError(loadError instanceof Error ? loadError.message : "We could not load your followers.");
      setStoryFollowersLoaded(true);
    }
  }

  async function createStory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const caption = storyCaption.trim();
    if (!caption && !storyFile) {
      setStoryError("Write a status or choose a photo or video.");
      return;
    }
    if (storyAudienceMode === "selected" && storyRecipientIds.length === 0) {
      setStoryError("Choose at least one follower for this status.");
      return;
    }
    if (storyFile && (
      !allowedStoryMediaTypes.has(storyFile.type) ||
      storyFile.size < 1 || storyFile.size > maximumStoryMediaSize
    )) {
      setStoryError("Choose a JPG, PNG, WebP, AVIF, MP4, or WebM file up to 10 MB.");
      return;
    }

    setStoryBusy(true);
    setStoryError("");
    const id = crypto.randomUUID();
    const mediaPath = storyFile ? `${user?.id}/${id}/media` : null;
    let uploadedPath: string | null = null;
    let storyCreated = false;
    try {
      if (storyFile && mediaPath) {
        const { error: uploadError } = await createSupabaseBrowserClient()
          .storage.from("user-stories")
          .upload(mediaPath, storyFile, {
            cacheControl: "60",
            contentType: storyFile.type,
            upsert: false,
          });
        if (uploadError) throw new Error("We could not upload that photo or video.");
        uploadedPath = mediaPath;
      }
      await api("/api/v1/stories", {
        method: "POST",
        body: JSON.stringify({
          id,
          caption,
          mediaPath,
          mediaMimeType: storyFile?.type ?? null,
          mediaSize: storyFile?.size ?? null,
          audienceMode: storyAudienceMode,
          recipientIds: storyAudienceMode === "selected" ? storyRecipientIds : [],
        }),
      });
      storyCreated = true;
      setStoryComposerOpen(false);
      setStoryCaption("");
      setStoryFile(null);
      await refreshWorkspace();
    } catch (createError) {
      if (!storyCreated && uploadedPath) {
        await createSupabaseBrowserClient().storage.from("user-stories").remove([uploadedPath]);
      }
      const message = createError instanceof Error ? createError.message : "We could not post that story.";
      if (storyCreated) setError(`Your status was posted, but the list could not refresh. ${message}`);
      else setStoryError(message);
    } finally {
      setStoryBusy(false);
    }
  }

  async function saveStoryVisibility(nextVisibility: StoryVisibility) {
    const previousVisibility = storyVisibility;
    setStoryVisibility(nextVisibility);
    setStoryPrivacyBusy(true);
    setStoryPrivacyError("");
    try {
      const result = await api<{ visibility: StoryVisibility }>("/api/v1/stories/privacy", {
        method: "PATCH",
        body: JSON.stringify({ visibility: nextVisibility }),
      });
      setStoryVisibility(result.visibility);
      await refreshWorkspace();
    } catch (privacyError) {
      setStoryVisibility(previousVisibility);
      setStoryPrivacyError(privacyError instanceof Error ? privacyError.message : "We could not save status privacy.");
    } finally {
      setStoryPrivacyBusy(false);
    }
  }

  async function deleteStory(story: UserStory) {
    setStoryBusy(true);
    try {
      await api(`/api/v1/stories/${story.id}`, { method: "DELETE" });
      setStoryViewerUserId("");
      await refreshWorkspace();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "We could not delete that story.");
    } finally {
      setStoryBusy(false);
    }
  }

  async function reactToStory(story: UserStory, reaction: string) {
    if (storyReactionBusyId === story.id) return;
    setStoryReactionBusyId(story.id);
    try {
      const result = await api<{ reaction: string | null }>(
        `/api/v1/stories/${story.id}/reactions`,
        { method: "POST", body: JSON.stringify({ reaction }) },
      );
      setStories((current) => current.map((item) =>
        item.id === story.id ? { ...item, my_reaction: result.reaction } : item,
      ));
    } catch (reactionError) {
      setError(reactionError instanceof Error ? reactionError.message : "We could not react to that story.");
    } finally {
      setStoryReactionBusyId("");
    }
  }

  function showNextStory() {
    const groupIndex = storyGroups.findIndex((group) => group.userId === storyViewerUserId);
    const group = storyGroups[groupIndex];
    if (!group) {
      setStoryViewerUserId("");
      return;
    }
    if (storyViewerIndex + 1 < group.stories.length) {
      setStoryViewerIndex((current) => current + 1);
      return;
    }
    const nextGroup = storyGroups[groupIndex + 1];
    if (nextGroup) {
      setStoryViewerUserId(nextGroup.userId);
      setStoryViewerIndex(0);
    } else {
      setStoryViewerUserId("");
    }
  }

  function showPreviousStory() {
    const groupIndex = storyGroups.findIndex((group) => group.userId === storyViewerUserId);
    const group = storyGroups[groupIndex];
    if (!group) return;
    if (storyViewerIndex > 0) {
      setStoryViewerIndex((current) => current - 1);
      return;
    }
    const previousGroup = storyGroups[groupIndex - 1];
    if (previousGroup) {
      setStoryViewerUserId(previousGroup.userId);
      setStoryViewerIndex(previousGroup.stories.length - 1);
    }
  }

  function replyToStory(story: UserStory) {
    const contact = contacts.find((item) => item.user_id === story.user_id);
    if (!contact) return;
    setStoryViewerUserId("");
    void openConversation(contact, story);
  }

  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (groupMemberIds.length < 2) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ conversationId: string }>("/api/v1/conversations", {
        method: "POST",
        body: JSON.stringify({
          type: "group",
          title: groupTitle,
          memberIds: groupMemberIds,
        }),
      });
      setGroupDialogOpen(false);
      setGroupError("");
      setGroupTitle("");
      setGroupMemberIds([]);
      setPanel("chats");
      selectConversation(result.conversationId);
    } catch (createError) {
      setGroupError(createError instanceof Error ? createError.message : "We could not create that group.");
      return;
    } finally {
      setBusy(false);
    }
    try {
      await refreshWorkspace();
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "The group was created, but your inbox could not refresh.");
    }
  }

  function toggleGroupMember(userId: string) {
    setGroupMemberIds((current) => {
      if (current.includes(userId)) return current.filter((memberId) => memberId !== userId);
      if (current.length >= 49) return current;
      return [...current, userId];
    });
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    const file = attachmentFile;
    const messageBody = !body && file?.type.startsWith("audio/") ? "Voice note" : body;
    if ((!messageBody && !file) || !selectedId || busy) return;
    const sendingViewOnce = viewOnceMode;
    const replyingTo = replyTarget;
    const replyingToStoryId = storyReplyTargetId;
    void api(`/api/v1/conversations/${selectedId}/typing`, { method: "POST", body: JSON.stringify({ typing: false }) }).catch(() => undefined);
    setBusy(true);
    setError("");
    let uploadedPath: string | null = null;
    const uploadedBucket = sendingViewOnce ? "view-once-uploads" : "chat-uploads";
    let supabaseClient: ReturnType<typeof createSupabaseBrowserClient> | null = null;
    try {
      let attachment: { path: string; name: string; mimeType: string; size: number } | undefined;
      if (file) {
        if (!user) throw new Error("Sign in again before sharing a file.");
        if (file.size > 10 * 1024 * 1024) throw new Error("Attachments must be 10 MB or smaller.");
        if (sendingViewOnce && !/^image\/(jpeg|png|webp|gif|avif)$|^video\/(mp4|webm)$/.test(file.type)) {
          throw new Error("View-once files must be an image or video.");
        }
        supabaseClient = createSupabaseBrowserClient();
        uploadedPath = `${selectedId}/${user.id}/${crypto.randomUUID()}`;
        const mimeType = file.type || "application/octet-stream";
        const { error: uploadError } = await supabaseClient.storage
          .from(uploadedBucket)
          .upload(uploadedPath, file, {
            cacheControl: "3600",
            contentType: mimeType,
            upsert: false,
          });
        if (uploadError) throw new Error("We could not upload that file. Please try again.");
        attachment = { path: uploadedPath, name: file.name, mimeType, size: file.size };
      }
      const result = await api<{ message: Message }>(`/api/v1/conversations/${selectedId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          body: messageBody,
          clientMessageId: crypto.randomUUID(),
          replyToMessageId: replyingTo?.id ?? null,
          storyReplyToId: replyingToStoryId || null,
          messageKind: sendingViewOnce ? "view_once" : "text",
          ...(attachment ? { attachment } : {}),
        }),
      });
      uploadedPath = null;
      const localReply = replyingTo
        ? {
            id: replyingTo.id,
            sender_id: replyingTo.sender_id,
            body: replyingTo.body,
            deleted_at: replyingTo.deleted_at,
            sender_display_name: replyingTo.sender_display_name,
          }
        : null;
      setMessages((current) => current.some((message) => message.id === result.message.id)
        ? current
        : [...current, {
            ...result.message,
            replyTo: result.message.replyTo ?? localReply,
            deliveryStatus: "sent",
          }]);
      setDraft("");
      setAttachmentFile(null);
      setViewOnceMode(false);
      if (attachmentInputRef.current) attachmentInputRef.current.value = "";
      setReplyTargetId("");
      setStoryReplyTargetId("");
      const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
      setConversations(refreshed.conversations);
    } catch (sendError) {
      if (uploadedPath && supabaseClient) {
        await supabaseClient.storage.from(uploadedBucket).remove([uploadedPath]);
      }
      setError(sendError instanceof Error ? sendError.message : "Your message could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function sendSticker(selection: EmojiSelection) {
    if (!selectedId || busy) return;
    setBusy(true);
    setError("");
    const metadata = selection.kind === "custom"
      ? { customEmojiId: selection.id }
      : { emoji: selection.emoji };
    try {
      const result = await api<{ message: Message }>(`/api/v1/conversations/${selectedId}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: "", clientMessageId: crypto.randomUUID(), messageKind: "sticker", metadata }),
      });
      setMessages((current) => current.some((message) => message.id === result.message.id) ? current : [...current, result.message]);
      const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
      setConversations(refreshed.conversations);
    } catch (stickerError) {
      setError(stickerError instanceof Error ? stickerError.message : "We could not send that sticker.");
    } finally {
      setBusy(false);
    }
  }

  async function prepareStickerFile(file: File | undefined) {
    if (!file) return;
    setError("");
    const imageAllowed = /^image\/(jpeg|png|webp|gif)$/.test(file.type);
    const videoAllowed = /^video\/(mp4|webm)$/.test(file.type);
    if ((!imageAllowed && !videoAllowed) || file.size > 10 * 1024 * 1024) {
      setError("Choose a PNG, JPG, WebP, GIF, MP4 or WebM sticker under 10 MB.");
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    if (videoAllowed) {
      try {
        const duration = await new Promise<number>((resolve, reject) => {
          const preview = document.createElement("video");
          preview.preload = "metadata";
          preview.onloadedmetadata = () => resolve(preview.duration);
          preview.onerror = () => reject(new Error("We could not read that video."));
          preview.src = previewUrl;
        });
        if (!Number.isFinite(duration) || duration <= 0 || duration > 10) {
          URL.revokeObjectURL(previewUrl);
          setError("Animated stickers must be 10 seconds or shorter.");
          return;
        }
      } catch (stickerError) {
        URL.revokeObjectURL(previewUrl);
        setError(stickerError instanceof Error ? stickerError.message : "We could not read that video.");
        return;
      }
    }
    setStickerMediaFile(file);
    setStickerMediaUrl(previewUrl);
    setStickerMediaOpen(true);
    setComposerToolsOpen(false);
  }

  async function sendStickerMedia() {
    const file = stickerMediaFile;
    const conversationId = selectedId;
    if (!file || !conversationId || !user || busy) return;
    setBusy(true);
    setError("");
    let uploadedPath: string | null = null;
    let supabaseClient: ReturnType<typeof createSupabaseBrowserClient> | null = null;
    try {
      supabaseClient = createSupabaseBrowserClient();
      uploadedPath = `${conversationId}/${user.id}/${crypto.randomUUID()}`;
      const { error: uploadError } = await supabaseClient.storage.from("chat-uploads").upload(uploadedPath, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: false,
      });
      if (uploadError) throw new Error("We could not upload that sticker. Please try again.");
      const result = await api<{ message: Message }>(`/api/v1/conversations/${conversationId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          body: "",
          clientMessageId: crypto.randomUUID(),
          messageKind: "sticker",
          metadata: { stickerMedia: true },
          attachment: { path: uploadedPath, name: file.name, mimeType: file.type, size: file.size },
        }),
      });
      uploadedPath = null;
      setMessages((current) => current.some((message) => message.id === result.message.id)
        ? current
        : [...current, { ...result.message, attachment_url: stickerMediaUrl }]);
      setStickerMediaOpen(false);
      setStickerMediaFile(null);
      await loadMessages(conversationId).catch(() => undefined);
      setStickerMediaUrl("");
      const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
      setConversations(refreshed.conversations);
    } catch (stickerError) {
      if (uploadedPath && supabaseClient) await supabaseClient.storage.from("chat-uploads").remove([uploadedPath]);
      setError(stickerError instanceof Error ? stickerError.message : "We could not send that sticker.");
    } finally {
      setBusy(false);
    }
  }

  function stopVoiceRecording() {
    const recorder = voiceRecorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  async function startVoiceRecording() {
    if (!selectedId || busy || viewOnceMode || recordingVoice) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice notes are not supported in this browser. Try a current mobile or desktop browser.");
      return;
    }
    try {
      setError("");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
      recorder.onerror = () => setError("The voice note could not be recorded. Please try again.");
      recorder.onstop = () => {
        const audio = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        stream.getTracks().forEach((track) => track.stop());
        voiceStreamRef.current = null;
        voiceRecorderRef.current = null;
        setRecordingVoice(false);
        if (!audio.size) return;
        const extension = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
        const note = new File([audio], `voice-note-${Date.now()}.${extension}`, { type: audio.type });
        if (note.size > 10 * 1024 * 1024) {
          setError("That voice note is over 10 MB. Record a shorter note and try again.");
          return;
        }
        setAttachmentFile(note);
        setVoiceRecordingSeconds(0);
      };
      voiceStartedAtRef.current = Date.now();
      setVoiceRecordingSeconds(0);
      recorder.start(250);
      voiceRecorderRef.current = recorder;
      setRecordingVoice(true);
    } catch (recordError) {
      voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
      voiceStreamRef.current = null;
      setError(recordError instanceof Error && recordError.name === "NotAllowedError"
        ? "Allow microphone access to record a voice note."
        : "We could not start recording. Please try again.");
    }
  }

  async function pickPhoneContact() {
    type PhoneRecord = { name?: string[]; tel?: string[] };
    const phoneContacts = (navigator as Navigator & {
      contacts?: { select: (properties: Array<"name" | "tel">, options?: { multiple?: boolean }) => Promise<PhoneRecord[]> };
    }).contacts;
    if (!phoneContacts || !window.isSecureContext) {
      setError("This browser cannot open your phone contacts here. Enter the contact name and number below.");
      return;
    }
    try {
      const [contact] = await phoneContacts.select(["name", "tel"], { multiple: false });
      if (!contact) return;
      setPhoneContactName(contact.name?.[0] ?? "");
      setPhoneContactNumber(contact.tel?.[0] ?? "");
    } catch (pickerError) {
      if (pickerError instanceof Error && pickerError.name === "AbortError") return;
      setError("We could not open your phone contacts. Enter the contact name and number below.");
    }
  }

  async function sharePhoneContact() {
    const name = phoneContactName.trim().replace(/[\u0000-\u001f\u007f]/g, "");
    const phoneNumber = phoneContactNumber.trim();
    if (!name || name.length > 120 || phoneNumber.length < 5 || phoneNumber.length > 40 || !/^[+\d(). -]+$/.test(phoneNumber)) {
      setError("Enter a contact name and a valid phone number.");
      return;
    }
    if (!selectedId || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ message: Message }>(`/api/v1/conversations/${selectedId}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: "", clientMessageId: crypto.randomUUID(), messageKind: "contact", metadata: { contactName: name, phoneNumber } }),
      });
      setMessages((current) => current.some((message) => message.id === result.message.id) ? current : [...current, result.message]);
      setShareContactOpen(false);
      setPhoneContactName("");
      setPhoneContactNumber("");
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : "We could not share that contact.");
    } finally {
      setBusy(false);
    }
  }

  async function shareContact(contact: Contact) {
    if (!selectedId || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ message: Message }>(`/api/v1/conversations/${selectedId}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: "", clientMessageId: crypto.randomUUID(), messageKind: "contact", metadata: { contactId: contact.user_id } }),
      });
      setMessages((current) => current.some((message) => message.id === result.message.id) ? current : [...current, result.message]);
      setShareContactOpen(false);
      setPhoneContactName("");
      setPhoneContactNumber("");
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : "We could not share that contact.");
    } finally {
      setBusy(false);
    }
  }

  function shareLocation() {
    if (!selectedId || busy) return;
    if (!navigator.geolocation) {
      setError("Location sharing is not available in this browser.");
      return;
    }
    const conversationId = selectedId;
    setBusy(true);
    setError("");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const result = await api<{ message: Message }>(`/api/v1/conversations/${conversationId}/messages`, {
          method: "POST",
          body: JSON.stringify({
            body: "",
            clientMessageId: crypto.randomUUID(),
            messageKind: "location",
            metadata: { latitude: coords.latitude, longitude: coords.longitude },
          }),
        });
        if (selectedId === conversationId) setMessages((current) => current.some((message) => message.id === result.message.id) ? current : [...current, result.message]);
        const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
        setConversations(refreshed.conversations);
      } catch (locationError) {
        setError(locationError instanceof Error ? locationError.message : "We could not share your location.");
      } finally {
        setBusy(false);
      }
    }, (locationError) => {
      setBusy(false);
      setError(locationError.code === locationError.PERMISSION_DENIED
        ? "Allow location access in your browser to share your location."
        : "We could not get your current location. Try again.");
    }, { enableHighAccuracy: false, timeout: 12_000, maximumAge: 30_000 });
  }

  async function openViewOnce(message: Message) {
    if (!selectedId || message.view_once_opened || message.sender_id === user?.id || openingViewOnceId) return;
    const conversationId = selectedId;
    setOpeningViewOnceId(message.id);
    setError("");
    try {
      const result = await api<{ content: Omit<OpenedViewOnceContent, "messageId"> }>(
        `/api/v1/conversations/${conversationId}/messages/${message.id}/view-once`,
        { method: "POST" },
      );
      if (selectedId !== conversationId) return;
      window.ChatterboxAndroid?.setSensitiveScreen(true);
      setOpenedViewOnceContent({ messageId: message.id, ...result.content });
      await loadMessages(conversationId).catch(() => undefined);
    } catch (viewOnceError) {
      setError(viewOnceError instanceof Error ? viewOnceError.message : "That one-time content could not be opened.");
      await loadMessages(conversationId).catch(() => undefined);
    } finally {
      setOpeningViewOnceId("");
    }
  }

  async function saveMessageEdit(messageId: string) {
    const body = editDraft.trim();
    if (!body || body.length > 4000 || !selectedId) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/conversations/${selectedId}/messages/${messageId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "edit", body }),
      });
      setEditingMessageId("");
      setEditDraft("");
      await loadMessages(selectedId);
      const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
      setConversations(refreshed.conversations);
    } catch (editError) {
      setError(editError instanceof Error ? editError.message : "We could not edit that message.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteMessage(messageId: string) {
    if (!selectedId || !window.confirm("Delete this message for everyone in the conversation?")) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/v1/conversations/${selectedId}/messages/${messageId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "delete" }),
      });
      if (editingMessageId === messageId) {
        setEditingMessageId("");
        setEditDraft("");
      }
      await loadMessages(selectedId);
      const refreshed = await api<{ conversations: ConversationSummary[] }>("/api/v1/conversations");
      setConversations(refreshed.conversations);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "We could not delete that message.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleReaction(message: Message, reaction: string) {
    if (!selectedId) return;
    const key = `${message.id}:${reaction}`;
    if (reactionBusyKey === key) return;
    const current = message.reactions ?? [];
    const existing = current.find((item) => item.reaction === reaction);
    const removing = Boolean(existing?.reactedByMe);
    const next = removing
      ? current.flatMap((item) => item.reaction !== reaction
        ? [item]
        : item.count > 1
          ? [{ ...item, count: item.count - 1, reactedByMe: false }]
          : [])
      : existing
        ? current.map((item) => item.reaction === reaction
          ? { ...item, count: item.count + 1, reactedByMe: true }
          : item)
        : [...current, { reaction, count: 1, reactedByMe: true }];

    setReactionBusyKey(key);
    setMessages((items) => items.map((item) => item.id === message.id
      ? { ...item, reactions: next }
      : item));
    try {
      await api(`/api/v1/conversations/${selectedId}/messages/${message.id}/reactions`, {
        method: removing ? "DELETE" : "POST",
        body: JSON.stringify({ reaction }),
      });
    } catch (reactionError) {
      setError(reactionError instanceof Error ? reactionError.message : "We could not update that reaction.");
      await loadMessages(selectedId).catch(() => undefined);
    } finally {
      setReactionBusyKey("");
    }
  }

  function selectEmoji(selection: EmojiSelection) {
    if (emojiPickerTarget?.kind === "sticker") {
      setEmojiPickerTarget(null);
      void sendSticker(selection);
      return;
    }
    if (emojiPickerTarget?.kind === "compose") {
      const text = selection.kind === "custom"
        ? `[[cb-emoji:${selection.id}]]`
        : selection.emoji;
      setDraft((current) => `${current}${current && !/\s$/u.test(current) ? " " : ""}${text}`);
      return;
    }

    if (emojiPickerTarget?.kind === "reaction") {
      setEmojiPickerTarget(null);
      void toggleReaction(
        emojiPickerTarget.message,
        selection.kind === "custom" ? selection.id : selection.emoji,
      );
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await createSupabaseBrowserClient().auth.signOut();
      router.replace("/login");
    } catch {
      setError("We could not sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const setupError = !supabaseConfigured
    ? "Add the Supabase URL and publishable key to frontend/.env.local, then restart the dev server."
    : "";
  if (setupError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F8F7FF] px-4 text-[#201A4B]">
        <div className="max-w-xl rounded-3xl border border-[#E8E5FA] bg-white p-8 shadow-xl">
          <h1 className="text-2xl font-bold">Connect Supabase to continue</h1>
          <p className="mt-3 text-sm leading-6 text-[#746E92]">{setupError}</p>
          <Link href="/login" className="mt-6 inline-flex rounded-xl bg-[#5B4BDB] px-5 py-3 font-semibold text-white">Go to sign in</Link>
        </div>
      </main>
    );
  }

  if (loading) {
    return <main className="flex min-h-screen items-center justify-center bg-[#F8F7FF] text-[#746E92]">Opening your inbox…</main>;
  }

  if (!profile?.chatter_tag) {
    return <ProfileSetup initialProfile={profile} onSave={saveProfile} busy={busy} error={profileError} />;
  }

  return (
    <main className="chat-app min-h-screen bg-[#0C1112] p-3 text-[#EAF0EE] sm:p-5">
      <header className="chat-brandbar"><BrandLogo size="small" tone="dark" /><button type="button" onClick={() => { setSelectedId(""); setPanel("profile"); }} aria-label="Open your profile" className="chat-mobile-profile"><Avatar name={profile.display_name} src={profile.avatar_url ?? undefined} size="md" /></button></header>
      <div className="chat-workspace mx-auto flex min-h-[calc(100vh-1.5rem)] max-w-[1500px] flex-col overflow-hidden rounded-[1.75rem] border border-[#2A3436] bg-[#151C1E] shadow-[0_20px_70px_rgba(0,0,0,0.32)] sm:min-h-[calc(100vh-2.5rem)] lg:flex-row" data-panel={panel} data-chat-open={selectedId ? "true" : "false"} data-selected={selectedId || panel === "feed" || panel === "channels" || panel === "kyle" || panel === "profile" || panel === "calls" ? "true" : "false"}>
        <nav className="chat-primary-nav" aria-label="Main sections">
          <Link href="/" className="chat-nav-wordmark" aria-label="Chatterbox home"><BrandLogo size="small" tone="dark" showWordmark={false} /></Link>
          <div className="chat-primary-nav-items">
            {primaryNavItems.map((item) => (
              <button key={item.id} type="button" onClick={() => { setSelectedId(""); setPanel(item.id); setError(""); }} aria-current={panel === item.id ? "page" : undefined} className={`chat-primary-nav-item ${panel === item.id ? "is-active" : ""}`}>
                <span className={`chat-primary-nav-icon ${item.color}`}><ChatIcon name={item.icon} size={21} /></span>
                <span>{item.label}</span>
                {item.id === "notifications" && unreadNotificationCount > 0 && <span className="chat-primary-nav-badge">{unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}</span>}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => { setSelectedId(""); setPanel("profile"); }} aria-label="Open your profile" aria-current={panel === "profile" ? "page" : undefined} className={`chat-nav-profile ${panel === "profile" ? "is-active" : ""}`}><Avatar name={profile.display_name} src={profile.avatar_url ?? undefined} /><span className="min-w-0"><strong>{profile.display_name}</strong><small>@{profile.chatter_tag}</small></span></button>
        </nav>
        <aside className="chat-sidebar relative flex w-full shrink-0 flex-col border-b border-[#2A3436] bg-[#151B1D] lg:w-[380px] lg:border-b-0 lg:border-r">
          <div className="chat-sidebar-header flex items-center justify-between px-5 py-5">
            <h1 className="chat-sidebar-title">{panel === "chats" ? "Messages" : panel === "people" ? "People" : panel === "notifications" ? "Notifications" : panel === "requests" ? "Requests" : panel === "statuses" ? "Statuses" : panel === "channels" ? "Channels" : panel === "kyle" ? "Kyle" : "Chatterbox"}</h1>
            <div className="flex items-center gap-2">
              {panel === "chats" && <button type="button" onClick={() => { setError(""); setGroupError(""); setGroupDialogOpen(true); }} disabled={busy || contacts.length < 2} aria-label="Create a group chat" title="Create a group chat" className="chat-new-chat-button"><ChatIcon name="plus" size={18} /></button>}
              {panel === "people" && <button type="button" onClick={() => setPanel("requests")} className="chat-header-action">Requests{incomingRequests.length > 0 && <span>{incomingRequests.length}</span>}</button>}
              {panel === "notifications" && unreadNotificationCount > 0 && <button type="button" onClick={() => void markNotificationsRead(null).catch((markError) => setError(markError instanceof Error ? markError.message : "Could not mark notifications read."))} className="chat-header-action">Mark all read</button>}
              {panel === "statuses" && <button type="button" onClick={() => void openStoryComposer()} aria-label="Add status" className="chat-new-chat-button"><ChatIcon name="plus" size={18} /></button>}
            </div>
          </div>
          <div className="chat-profile-button flex items-center gap-2 px-5 pb-5 text-left">
            <button type="button" onClick={() => { setSelectedId(""); setPanel("profile"); }} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2 text-left hover:bg-[#F7F6FD]" aria-label="Open your profile">
              <Avatar name={profile.display_name} src={profile.avatar_url ?? undefined} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{profile.display_name}</span>
                <span className="block truncate text-sm text-[#827B9D]">@{profile.chatter_tag}</span>
              </span>
            </button>
            <button type="button" onClick={() => { setProfileError(""); setProfileDialogOpen(true); }} aria-label="Edit your profile and settings" className="rounded-lg px-2.5 py-2 text-xs font-semibold text-[#AFA6FF] hover:bg-white/5">Edit</button>
          </div>
          <section aria-label="Status stories" className={`chat-story-panel border-y border-[#EEEAFB] px-4 py-3 ${panel === "statuses" ? "" : "hidden"}`}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#9690AF]">Status</h2>
                <p className="story-privacy-note mt-0.5 text-[10px] text-[#A19BB8]">{storyVisibilityOptions.find((item) => item.value === storyVisibility)?.label ?? "My contacts"} · 24 hours</p>
              </div>
              <button
                type="button"
                onClick={() => void openStoryComposer()}
                className="rounded-lg bg-[#EEEAFE] px-2.5 py-1.5 text-[11px] font-semibold text-[#5143C9] hover:bg-[#E4E0FF]"
              >
                + Add status
              </button>
            </div>
            <label className="mb-3 block rounded-xl border border-[#303a3c] bg-[#1c2426] p-3">
          <span className="block text-xs font-semibold text-[#E6EDEB]">Default audience for new statuses</span>
              <select
                value={storyVisibility}
                disabled={storyPrivacyBusy}
                onChange={(event) => void saveStoryVisibility(event.target.value as StoryVisibility)}
                className="mt-2 min-h-10 w-full rounded-lg border border-[#394345] bg-[#151b1d] px-3 text-xs text-[#E6EDEB] outline-none focus:border-[#8e7df0] disabled:opacity-60"
                aria-label="Choose who can see your statuses"
              >
                {storyVisibilityOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <span className="mt-2 block text-[10px] leading-5 text-[#9aa6a3]">{storyPrivacyBusy ? "Saving audience…" : storyVisibilityDescription}</span>
              {storyPrivacyError && <span role="alert" className="mt-2 block text-[10px] text-rose-300">{storyPrivacyError}</span>}
            </label>
            <div className="flex gap-3 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => ownStories.length
                  ? (setStoryViewerUserId(user?.id ?? ""), setStoryViewerIndex(0))
                  : void openStoryComposer()}
                className="flex w-14 shrink-0 flex-col items-center gap-1.5 text-center"
                aria-label={ownStories.length ? "View your status" : "Add your status"}
              >
                <span className={`relative rounded-full p-[2px] ${ownStories.length ? "bg-gradient-to-tr from-[#E66E9F] via-[#8B61E8] to-[#F0A83A]" : "bg-[#E4E0F2]"}`}>
                  <span className="block rounded-full bg-white p-[2px]"><Avatar name={profile.display_name} src={profile.avatar_url ?? undefined} size="sm" /></span>
                  {!ownStories.length && <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-[#5B4BDB] text-[10px] font-bold leading-none text-white">+</span>}
                </span>
                <span className="w-full truncate text-[10px] font-medium text-[#746E92]">Your status</span>
              </button>
              {storyGroups.filter((group) => group.userId !== user?.id).map((group) => {
                const contact = contacts.find((item) => item.user_id === group.userId);
                const recentStory = group.stories.at(-1);
                const displayName = recentStory?.author_display_name ?? contact?.display_name ?? "Chatterbox member";
                const avatarUrl = recentStory?.author_avatar_url ?? contact?.avatar_url ?? undefined;
                return (
                  <button
                    key={group.userId}
                    type="button"
                    onClick={() => { setStoryViewerUserId(group.userId); setStoryViewerIndex(0); }}
                    className="flex w-14 shrink-0 flex-col items-center gap-1.5 text-center"
                    aria-label={`View ${displayName}'s status`}
                  >
                    <span className="rounded-full bg-gradient-to-tr from-[#E66E9F] via-[#8B61E8] to-[#F0A83A] p-[2px]">
                      <span className="block rounded-full bg-white p-[2px]"><Avatar name={displayName} src={avatarUrl} size="sm" /></span>
                    </span>
                    <span className="w-full truncate text-[10px] font-medium text-[#746E92]">{displayName.split(" ")[0]}</span>
                  </button>
                );
              })}
              {storyGroups.filter((group) => group.userId !== user?.id).length === 0 && <p className="self-center py-2 text-[11px] text-[#A19BB8]">No new statuses yet.</p>}
            </div>
          </section>
          {error && <p role="alert" className="mx-4 mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}

          <div className="chat-conversation-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {panel === "notifications" && (
              <section aria-label="Notifications" className="chat-notifications-page">
                <div className="chat-notification-filters" role="group" aria-label="Filter notifications">
                  {(["all", "messages", "requests", "statuses"] as const).map((filter) => (
                    <button key={filter} type="button" aria-pressed={notificationFilter === filter} onClick={() => setNotificationFilter(filter)}>{filter === "all" ? "All" : filter === "messages" ? "Messages" : filter === "requests" ? "Requests" : "Statuses"}</button>
                  ))}
                </div>
                {visibleNotifications.length === 0 ? (
                  <div className="chat-notifications-empty"><ChatIcon name="bell" size={26} /><h2>{notifications.length ? "No updates in this filter" : "You’re all caught up"}</h2><p>New messages, requests and status activity will appear here.</p></div>
                ) : <>
                  <h2 className="chat-notification-day">Recent</h2>
                  <div className="chat-notification-list">
                    {visibleNotifications.map((notification) => {
                      const actor = notification.actor_display_name ?? "Someone";
                      const description = notification.notification_type === "contact_request"
                        ? "sent you a contact request"
                        : notification.notification_type === "story_reply"
                          ? "replied to your status"
                          : notification.notification_type === "story_reaction"
                            ? `${notification.reaction ?? "✨"} reacted to your status`
                            : "sent you a message";
                      const icon = notification.notification_type === "contact_request" ? "people" : notification.notification_type === "story_reaction" ? "status" : notification.notification_type === "message" || notification.notification_type === "story_reply" ? "chats" : "bell";
                      return <button key={notification.notification_id} type="button" onClick={() => void openNotification(notification)} className={`chat-notification-row ${notification.read_at ? "" : "is-unread"}`}>
                        <span className="chat-notification-dot" aria-hidden="true" />
                        <span className="chat-notification-avatar"><ChatIcon name={icon} size={20} /></span>
                        <span className="min-w-0 flex-1"><span className="block text-sm leading-6"><strong>{actor}</strong> {description}</span><time className="mt-1 block text-xs text-[#9aa6a2]">{new Date(notification.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time></span>
                        {!notification.read_at && <span className="chat-unread-dot" aria-label="Unread" />}
                      </button>;
                    })}
                  </div>
                </>}
              </section>
            )}

            {panel === "statuses" && (
              <section aria-label="Recent statuses" className="chat-statuses-page">
                <div className="chat-statuses-heading"><div><h2>Recent updates</h2><p>Statuses disappear after 24 hours.</p></div><button type="button" onClick={() => void openStoryComposer()} className="chat-header-action">＋ Add status</button></div>
                {storyGroups.filter((group) => group.userId !== user?.id).length === 0 ? <p className="chat-empty-note">No new statuses yet. Add a status to let your contacts know what’s happening.</p> : <div className="chat-status-list">
                  {storyGroups.filter((group) => group.userId !== user?.id).map((group) => {
                    const story = group.stories.at(-1);
                    if (!story) return null;
                    const contact = contacts.find((item) => item.user_id === group.userId);
                    const author = story.author_display_name ?? contact?.display_name ?? "Chatterbox member";
                    const storyIndex = group.stories.findIndex((item) => item.id === story.id);
                    return <button key={group.userId} type="button" onClick={() => { setStoryViewerUserId(group.userId); setStoryViewerIndex(storyIndex); }} className="chat-status-row">
                      <span className="chat-status-row-avatar"><Avatar name={author} src={story.author_avatar_url ?? contact?.avatar_url ?? undefined} /></span>
                      <span className="min-w-0 flex-1"><strong className="block truncate">{author}</strong><time className="mt-1 block text-xs text-[#9aa6a2]">{new Date(story.created_at).toLocaleString([], { hour: "numeric", minute: "2-digit" })}</time></span>
                      <span className="chat-status-caption">{story.caption || "Shared a moment"}</span>
                      {story.media_url && isPreviewableImage(story.media_mime_type) && (
                        // eslint-disable-next-line @next/next/no-img-element -- Status thumbnails use short-lived authenticated storage URLs.
                        <img src={story.media_url} alt="" className="chat-status-thumbnail" />
                      )}
                      {story.media_url && isPreviewableVideo(story.media_mime_type) && <video src={story.media_url} muted playsInline preload="metadata" className="chat-status-thumbnail" />}
                      <span className="chat-status-expiry">24h</span>
                    </button>;
                  })}
                </div>}
              </section>
            )}

            {panel === "chats" && (
              <section aria-label="Conversations">
                <div className="mb-2 flex items-center justify-between px-2">
                  <h2 className="text-sm font-bold text-[#EAF0EE]">{chatFilter === "archived" ? "Archived chats" : "Recent"}</h2>
                </div>
                <div className="chat-search-box mb-3">
                  <ChatIcon name="search" size={18} />
                  <input value={chatSearch} onChange={(event) => setChatSearch(event.target.value)} placeholder="Search or start a new chat" aria-label="Search chats" />
                </div>
                <div className="chat-filter-list" role="group" aria-label="Filter chats">
                  {(["all", "unread", "groups", "archived"] as const).map((filter) => (
                    <button key={filter} type="button" aria-pressed={chatFilter === filter} className="chat-filter-chip" onClick={() => setChatFilter(filter)}>
                      {filter === "all" ? "All" : filter === "unread" ? "Unread" : filter === "groups" ? "Groups" : "Archived"}
                    </button>
                  ))}
                </div>
                {conversations.length === 0 ? (
                  <p className="rounded-xl px-3 py-5 text-sm leading-6 text-[#8A84A6]">Your conversations will appear here. Add a contact to start a chat.</p>
                ) : visibleConversations.length === 0 ? (
                  <p className="rounded-xl px-3 py-5 text-sm leading-6 text-[#8A84A6]">{chatFilter === "archived" ? "No archived chats." : "No chats match those filters."}</p>
                ) : visibleConversations.map((conversation) => {
                  const name = conversation.title ?? conversation.other_display_name ?? "Conversation";
                  const isActive = conversation.conversation_id === selectedId &&
                    conversation.other_user_id && presenceByUserId[conversation.other_user_id]?.presence_status === "online";
                  return (
                    <div key={conversation.conversation_id} className="chat-conversation-list-item">
                    <button type="button" aria-current={selectedId === conversation.conversation_id ? "true" : undefined} onClick={() => selectConversation(conversation.conversation_id)} className={`chat-conversation-row flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-3 text-left transition ${selectedId === conversation.conversation_id ? "bg-[#F0EEFF]" : "hover:bg-[#F7F6FD]"}`}>
                      <span className="relative shrink-0"><Avatar name={name} src={conversation.conversation_type === "direct" ? conversation.other_avatar_url ?? undefined : undefined} />{isActive && <span className="chat-presence-dot absolute bottom-0 right-0" aria-label="Active now" />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold">{name}</span>
                          {conversation.last_message_created_at && <time className="shrink-0 text-[10px] text-[#A19BB8]">{new Date(conversation.last_message_created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>}
                        </span>
                        <span className="mt-1 block truncate text-xs text-[#8A84A6]">{conversation.last_message_body ?? "Start a conversation"}</span>
                      </span>
                      {conversation.unread_count > 0 && <span className="rounded-full bg-[#36845B] px-2 py-0.5 text-[10px] font-bold text-white">{conversation.unread_count}</span>}
                    </button>
                    <button type="button" className="chat-conversation-archive" aria-label={conversation.archived_at ? `Unarchive ${name}` : `Archive ${name}`} title={conversation.archived_at ? "Unarchive chat" : "Archive chat"} onClick={() => void toggleConversationArchive(conversation)}><ChatIcon name={conversation.archived_at ? "unarchive" : "archive"} size={17} /></button>
                    </div>
                  );
                })}
              </section>
            )}

            {panel === "people" && (
              <section aria-label="Find people">
                <h2 className="mb-2 px-2 text-xs font-bold uppercase tracking-[0.16em] text-[#9690AF]">Find people</h2>
                <input value={query} onChange={(event) => {
                  const nextQuery = event.target.value;
                  setQuery(nextQuery);
                  setSearchResults([]);
                  if (nextQuery.trim().replace(/^@/, "").length < 2) setSearchBusy(false);
                }} placeholder="Search by name or ChatterTag" aria-label="Search by name or ChatterTag" className="mb-3 w-full rounded-xl border border-[#E5E1F4] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#796FE0]" />
                {searchBusy && <p className="px-2 py-2 text-xs text-[#9690AF]">Searching…</p>}
                {!followFeatureAvailable && <p className="chat-follow-unavailable" role="status">{followError || "Loading follow requests…"}</p>}
                {!searchBusy && query.replace(/^@/, "").length >= 2 && visibleSearchResults.length === 0 && <p className="px-2 py-2 text-sm text-[#8A84A6]">No matching profiles yet.</p>}
                <div className="chat-people-grid">
                  {visibleSearchResults.map((person) => {
                    const alreadyContact = contacts.some((contact) => contact.user_id === person.id);
                    const isFollowing = followingUserIds.includes(person.id);
                    const pendingOut = followRequests.some((request) => request.direction === "outgoing" && request.to_user_id === person.id);
                    const pendingIn = followRequests.some((request) => request.direction === "incoming" && request.from_user_id === person.id);
                    return (
                      <div key={person.id} className="chat-person-row flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-[#F7F6FD]">
                        <Avatar name={person.display_name} src={person.avatar_url ?? undefined} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{person.display_name}</p>
                          <p className="truncate text-xs text-[#8A84A6]">@{person.chatter_tag}</p>
                          {person.about && <p className="mt-1 line-clamp-2 text-xs text-[#746E92]">{person.about}</p>}
                        </div>
                        <div className="chat-person-actions">
                          <button type="button" disabled={busy || !followFeatureAvailable} onClick={() => void updateProfileFollow(person)} className="chat-person-follow">
                            {pendingIn ? "Accept follow" : isFollowing ? "Following" : pendingOut ? "Requested" : "Follow"}
                          </button>
                          {alreadyContact
                            ? <button type="button" disabled={busy} onClick={() => { const contact = contacts.find((item) => item.user_id === person.id); if (contact) void openConversation(contact); }} className="chat-person-message">Message</button>
                            : outgoingIds.has(person.id)
                              ? <span className="chat-person-requested">Chat requested</span>
                              : <button type="button" disabled={busy} onClick={() => void sendContactRequest(person.id)} className="chat-person-message">Request chat</button>}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <h2 className="mb-2 mt-6 px-2 text-xs font-bold uppercase tracking-[0.16em] text-[#9690AF]">Your contacts</h2>
                {contacts.length === 0 ? <p className="px-2 py-2 text-sm text-[#8A84A6]">Accepted contacts show up here.</p> : contacts.map((contact) => (
                  <div key={contact.user_id} className="flex items-center gap-3 rounded-xl px-2 py-3">
                    <Avatar name={contact.display_name} src={contact.avatar_url ?? undefined} size="sm" />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{contact.display_name}</p><p className="truncate text-xs text-[#8A84A6]">@{contact.chatter_tag}</p></div>
                    <button type="button" disabled={busy} onClick={() => void openConversation(contact)} className="rounded-lg bg-[#5B4BDB] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Message</button>
                  </div>
                ))}
              </section>
            )}

            {panel === "requests" && (
              <section aria-label="Contact requests">
                <h2 className="mb-2 px-2 text-xs font-bold uppercase tracking-[0.16em] text-[#9690AF]">Follow requests</h2>
                {followError && <p className="chat-follow-unavailable" role="status">{followError}</p>}
                {followRequests.filter((request) => request.direction === "incoming").length === 0
                  ? <p className="px-2 py-3 text-sm text-[#8A84A6]">No pending follow requests.</p>
                  : followRequests.filter((request) => request.direction === "incoming").map((request) => (
                    <div key={request.request_id} className="rounded-2xl p-3 hover:bg-[#F7F6FD]">
                      <div className="flex items-center gap-3"><Avatar name={request.from_display_name} size="sm" /><div className="min-w-0"><p className="truncate text-sm font-semibold">{request.from_display_name}</p><p className="truncate text-xs text-[#8A84A6]">@{request.from_chatter_tag} wants to follow you</p></div></div>
                      <div className="mt-3 flex gap-2"><button type="button" disabled={busy} onClick={() => void decideFollowRequest(request.request_id, "accepted")} className="flex-1 rounded-lg bg-[#5B4BDB] px-3 py-2 text-xs font-semibold text-white">Accept follow</button><button type="button" disabled={busy} onClick={() => void decideFollowRequest(request.request_id, "declined")} className="flex-1 rounded-lg border border-[#DDD7FF] px-3 py-2 text-xs font-semibold text-[#615A7C]">Decline</button></div>
                    </div>
                  ))}
                <h2 className="mb-2 px-2 text-xs font-bold uppercase tracking-[0.16em] text-[#9690AF]">Incoming requests</h2>
                {incomingRequests.length === 0 ? <p className="px-2 py-4 text-sm text-[#8A84A6]">No pending requests.</p> : incomingRequests.map((request) => (
                  <div key={request.request_id} className="rounded-2xl p-3 hover:bg-[#F7F6FD]">
                    <div className="flex items-center gap-3"><Avatar name={request.from_display_name} size="sm" /><div className="min-w-0"><p className="truncate text-sm font-semibold">{request.from_display_name}</p><p className="truncate text-xs text-[#8A84A6]">@{request.from_chatter_tag}</p></div></div>
                    <div className="mt-3 flex gap-2"><button type="button" disabled={busy} onClick={() => void decideRequest(request.request_id, "accepted")} className="flex-1 rounded-lg bg-[#5B4BDB] px-3 py-2 text-xs font-semibold text-white">Accept</button><button type="button" disabled={busy} onClick={() => void decideRequest(request.request_id, "declined")} className="flex-1 rounded-lg border border-[#DDD7FF] px-3 py-2 text-xs font-semibold text-[#615A7C]">Decline</button></div>
                  </div>
                ))}
                <h2 className="mb-2 mt-6 px-2 text-xs font-bold uppercase tracking-[0.16em] text-[#9690AF]">Sent requests</h2>
                {requests.filter((request) => request.from_user_id === user?.id).length === 0 ? <p className="px-2 py-2 text-sm text-[#8A84A6]">No sent requests.</p> : requests.filter((request) => request.from_user_id === user?.id).map((request) => <p key={request.request_id} className="rounded-xl px-2 py-3 text-sm text-[#746E92]">@{request.to_chatter_tag} · Pending</p>)}
              </section>
            )}
            {panel === "statuses" && (
              <section aria-label="Statuses">
                <h2 className="mb-2 px-2 text-xs font-bold uppercase tracking-[0.16em] text-[#9690AF]">Statuses</h2>
                <p className="px-2 py-2 text-sm text-[#8A84A6]">Statuses disappear after 24 hours. Tap a circle above to view one or add your own.</p>
              </section>
            )}
          </div>
          <div className="chat-sidebar-footer border-t border-[#EEEAFB] px-5 py-3 text-xs text-[#A19BB8]">Signed in as {user?.email}</div>
        </aside>

        <section className={`chat-conversation-pane relative flex min-h-[65vh] min-w-0 flex-1 flex-col bg-white lg:min-h-0 ${sensitiveScreen ? "chat-sensitive-surface" : ""}`} style={{ "--chat-accent": chatAppearance.accent_color } as CSSProperties}>
          {selectedConversation ? (
            <>
              <header className="chat-topbar flex items-center gap-3 border-b border-[#EEEAFB] px-5 py-4 sm:px-7">
                <button type="button" className="chat-icon-button chat-mobile-back" onClick={() => selectConversation("")} aria-label="Back to chats"><ChatIcon name="back" /></button>
                {selectedConversation.conversation_type === "direct" ? (
                  <button
                    type="button"
                    className="chat-profile-trigger"
                    onClick={() => { if (selectedConversation.other_user_id) setProfileDetailsUserId(selectedConversation.other_user_id); }}
                    aria-label={`View ${selectedConversation.other_display_name ?? "contact"}'s profile`}
                  >
                    <Avatar name={selectedConversation.other_display_name ?? "Contact"} src={selectedConversation.other_avatar_url ?? undefined} />
                    <span className="min-w-0 text-left"><span className="block truncate font-bold">{selectedConversation.other_display_name ?? "Conversation"}</span><span className="chat-topbar-subtitle flex items-center gap-1.5 truncate text-xs">{typingUserIds.length === 0 && selectedPresence?.presence_status === "online" && <span className="chat-presence-dot" aria-hidden="true" />}{typingLabel}</span></span>
                  </button>
                ) : (
                  <>
                    <Avatar name={selectedConversation.title ?? "Group conversation"} />
                    <div className="min-w-0"><h1 className="truncate font-bold">{selectedConversation.title ?? "Group conversation"}</h1><p className="chat-topbar-subtitle text-xs">Group conversation</p></div>
                  </>
                )}
                <div className="chat-topbar-actions">
                  <div id="chatterbox-call-actions" />
                  <button type="button" onClick={() => void openChatSettings()} className="chat-icon-button" aria-label="Chat settings" title="Chat settings"><ChatIcon name="settings" /></button>
                </div>
              </header>
              {conversationControls.incognitoMode && (
                <p className="chat-protection-warning" role="note">{nativeScreenProtectionAvailable
                  ? "System screenshots and screen recordings are blocked in Chatterbox Secure for Android. A separate camera can still photograph this screen."
                  : "This browser cannot block screenshots. Use Chatterbox Secure for Android for system screenshot blocking. A separate camera can still photograph this screen."}</p>
              )}
              <div className={`chat-wallpaper relative flex-1 space-y-3 overflow-y-auto px-4 py-6 sm:px-8 ${conversationControls.incognitoMode ? "chat-sensitive-surface" : ""}`} data-chat-background={chatAppearance.background}>
                {messageLoading && visibleMessages.length === 0 && <p className="py-8 text-center text-sm text-[#8A84A6]">Loading messages…</p>}
                {!messageLoading && visibleMessages.length === 0 && <div className="mx-auto mt-12 max-w-sm text-center"><span className="text-4xl">✦</span><h2 className="mt-4 text-lg font-bold">Say hello</h2><p className="mt-2 text-sm leading-6 text-[#8A84A6]">This is the beginning of your conversation.</p></div>}
                {visibleMessages.map((message, messageIndex) => {
                  const own = message.sender_id === user?.id;
                  const previousMessage = visibleMessages[messageIndex - 1];
                  const nextMessage = visibleMessages[messageIndex + 1];
                  const followsSameSender = Boolean(previousMessage
                    && previousMessage.sender_id === message.sender_id
                    && Date.parse(message.created_at) - Date.parse(previousMessage.created_at) <= 5 * 60 * 1000);
                  const precedesSameSender = Boolean(nextMessage
                    && nextMessage.sender_id === message.sender_id
                    && Date.parse(nextMessage.created_at) - Date.parse(message.created_at) <= 5 * 60 * 1000);
                  const canManage = own && !message.deleted_at && !message.event && (message.message_kind ?? "text") === "text" && now !== null && now - Date.parse(message.created_at) <= 15 * 60 * 1000;
                  const isEditing = editingMessageId === message.id;
                  const downloadHref = `/api/v1/conversations/${selectedId}/messages/${message.id}/download`;
                  const stickerEmoji = typeof message.metadata?.emoji === "string" ? message.metadata.emoji : "";
                  const stickerCustomId = typeof message.metadata?.customEmojiId === "string" ? message.metadata.customEmojiId : "";
                  const stickerCustom = customEmojis.find((emoji) => emoji.id === stickerCustomId);
                  const sharedContactId = typeof message.metadata?.contactId === "string" ? message.metadata.contactId : "";
                  const sharedContactName = typeof message.metadata?.contactName === "string" ? message.metadata.contactName : "Chatterbox contact";
                  const sharedContactTag = typeof message.metadata?.contactTag === "string" ? message.metadata.contactTag : "";
                  const sharedContactPhone = typeof message.metadata?.phoneNumber === "string" ? message.metadata.phoneNumber : "";
                  const latitude = typeof message.metadata?.latitude === "number" ? message.metadata.latitude : null;
                  const longitude = typeof message.metadata?.longitude === "number" ? message.metadata.longitude : null;
                  const mapUrl = latitude !== null && longitude !== null
                    ? `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`
                    : null;
                  return (
                    <div key={message.id} className={`chat-message-row flex ${own ? "chat-message-row-own justify-end" : "chat-message-row-incoming justify-start"} ${followsSameSender ? "is-grouped-top" : ""} ${precedesSameSender ? "is-grouped-bottom" : ""}`}>
                      <div className="max-w-[85%] sm:max-w-[70%]">
                        <div className={`chat-bubble rounded-2xl px-4 py-3 ${own ? "chat-bubble-own rounded-br-md" : "chat-bubble-incoming rounded-bl-md"}`}>
                          {message.replyTo && !isEditing && (
                            <div className={`mb-2 rounded-lg border-l-2 px-2.5 py-1.5 ${own ? "border-white/60 bg-white/10" : "border-[#8F85E8] bg-white/70"}`}>
                              <p className={`text-[10px] font-bold ${own ? "text-white/85" : "text-[#655C96]"}`}>
                                {message.replyTo.sender_id === user?.id
                                  ? "You"
                                  : message.replyTo.sender_display_name ?? "Message"}
                              </p>
                              <MessageText text={message.replyTo.deleted_at ? "Message deleted" : message.replyTo.body} emojis={customEmojis} className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-xs opacity-80" />
                            </div>
                          )}
                          {selectedConversation.conversation_type === "group" && (
                            <p className={`mb-1 text-xs font-semibold ${own ? "text-white/75" : "text-[#655C96]"}`}>
                              {own ? "You" : message.sender_display_name ?? "Group member"}
                            </p>
                          )}
                          {isEditing ? (
                            <textarea
                              autoFocus
                              maxLength={4000}
                              value={editDraft}
                              onChange={(event) => setEditDraft(event.target.value)}
                              aria-label="Edit message"
                              className="min-h-20 w-full min-w-56 resize-y rounded-lg border border-white/30 bg-white/10 p-2 text-sm leading-6 outline-none focus:ring-2 focus:ring-white/40"
                            />
                          ) : message.event && !message.deleted_at ? (
                              <div className={`chat-event-card min-w-60 rounded-xl p-3 ${own ? "bg-white/10" : "bg-white"}`}>
                              <p className={`text-[10px] font-bold uppercase tracking-[0.14em] ${own ? "text-white/75" : "text-[#796FE0]"}`}>📅 Chatterbox event</p>
                              <h3 className="mt-1 text-base font-bold">{message.event.title}</h3>
                              <p className={`mt-1 text-xs ${own ? "text-white/80" : "text-[#746E92]"}`}>{new Date(message.event.starts_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>
                              {message.event.location && <p className={`mt-2 break-words text-xs ${own ? "text-white/85" : "text-[#514B68]"}`}>📍 {message.event.location}</p>}
                              {message.event.description && <p className={`mt-2 whitespace-pre-wrap break-words text-sm ${own ? "text-white/90" : "text-[#514B68]"}`}>{message.event.description}</p>}
                            </div>
                          ) : !isEditing && message.message_kind === "contact" ? (
                            message.deleted_at ? <MessageText text="Message deleted" emojis={customEmojis} /> : (
                              <div className="min-w-56 rounded-xl border border-current/10 bg-black/10 px-3 py-3">
                                <p className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-70">{sharedContactPhone ? "Mobile contact" : "Chatterbox contact"}</p>
                                <p className="mt-1 font-semibold">{sharedContactName}</p>
                                {sharedContactTag && <p className="mt-0.5 text-xs opacity-75">@{sharedContactTag}</p>}
                                {sharedContactPhone && <a href={`tel:${sharedContactPhone.replace(/[^+\d]/g, "")}`} className="mt-2 block text-sm font-semibold text-[#bde8d2] underline-offset-4 hover:underline">{sharedContactPhone}</a>}
                                {sharedContactId && sharedContactTag && <button type="button" onClick={() => setProfileDetailsUserId(sharedContactId)} className="mt-3 rounded-lg bg-white/15 px-3 py-2 text-xs font-bold hover:bg-white/25">View profile</button>}
                              </div>
                            )
                          ) : !isEditing && message.message_kind === "view_once" ? (
                            <div className="min-w-48 rounded-xl border border-current/10 bg-black/10 px-3 py-3">
                              <div className="flex items-center gap-3">
                                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/10 text-xl" aria-hidden="true">◉</span>
                                <div className="min-w-0 flex-1">
                                  <p className="font-semibold">{message.deleted_at ? "Message deleted" : message.body}</p>
                                  <p className="mt-0.5 text-xs opacity-75">{own ? "View-once content sent" : message.view_once_opened ? "Already opened" : "Opens once and expires in 7 days"}</p>
                                </div>
                              </div>
                              {!own && !message.deleted_at && !message.view_once_opened && (
                                <button type="button" disabled={openingViewOnceId === message.id} onClick={() => void openViewOnce(message)} className="mt-3 w-full rounded-lg bg-white/15 px-3 py-2 text-xs font-bold hover:bg-white/25 disabled:opacity-60">{openingViewOnceId === message.id ? "Opening…" : "Open once"}</button>
                              )}
                            </div>
                          ) : !isEditing && message.message_kind === "sticker" ? (
                            message.deleted_at ? <MessageText text="Message deleted" emojis={customEmojis} /> : (
                              <div className="flex min-h-20 min-w-20 items-center justify-center p-1" aria-label="Sticker">
                                {message.attachment_url && isPreviewableImage(message.attachment_mime_type) ? (
                                  // eslint-disable-next-line @next/next/no-img-element -- In-chat sticker media uses short-lived signed storage URLs.
                                  <img src={message.attachment_url} alt="Sticker" className="max-h-56 max-w-56 rounded-xl object-contain" />
                                ) : message.attachment_url && isPreviewableVideo(message.attachment_mime_type) ? (
                                  <video src={message.attachment_url} autoPlay loop muted playsInline aria-label="Animated sticker" className="max-h-56 max-w-56 rounded-xl object-contain" />
                                ) : stickerCustom ? <EmojiImage src={stickerCustom.image_url} size="h-20 w-20" /> : <span className="text-6xl leading-none">{stickerEmoji || "✨"}</span>}
                              </div>
                            )
                          ) : !isEditing && message.message_kind === "location" ? (
                            <div className="min-w-52 rounded-xl border border-current/10 bg-black/10 px-3 py-3">
                              <p className="font-semibold">{message.deleted_at ? "Message deleted" : "📍 Shared a location"}</p>
                              {mapUrl && !message.deleted_at && <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex rounded-lg bg-white/15 px-3 py-2 text-xs font-bold underline-offset-2 hover:bg-white/25 hover:underline">Open map</a>}
                            </div>
                          ) : (
                            <>
                              {(!message.attachment_path || message.body !== "Shared a file") && <MessageText text={message.deleted_at ? "Message deleted" : message.body} emojis={customEmojis} />}
                              {message.attachment_path && !message.deleted_at && (
                                <div className={message.body !== "Shared a file" ? "mt-2" : ""}>
                                  {message.attachment_url && message.attachment_mime_type?.startsWith("audio/") ? (
                                    <audio src={message.attachment_url} controls preload="metadata" aria-label="Voice note" className="max-w-full" />
                                  ) : message.attachment_url && isPreviewableImage(message.attachment_mime_type) ? (
                                    // eslint-disable-next-line @next/next/no-img-element -- File previews use short-lived authenticated Supabase URLs.
                                    <img src={message.attachment_url} alt={message.attachment_name ?? "Shared image"} className="max-h-72 max-w-full rounded-xl object-contain" />
                                  ) : message.attachment_url && isPreviewableVideo(message.attachment_mime_type) ? (
                                    <video src={message.attachment_url} controls preload="metadata" className="max-h-72 max-w-full rounded-xl" />
                                  ) : !isPreviewableImage(message.attachment_mime_type) && !isPreviewableVideo(message.attachment_mime_type) ? (
                                    <div className="flex min-w-56 items-center gap-3 rounded-xl border border-current/15 bg-white/10 px-3 py-3 text-sm font-semibold">
                                      <span className="text-xl">📎</span><span className="min-w-0 flex-1 truncate">{message.attachment_name ?? "Shared file"}<span className="mt-0.5 block text-xs font-normal opacity-70">{message.attachment_size ? `${(message.attachment_size / 1024 / 1024).toFixed(1)} MB` : "Shared file"}</span></span>
                                    </div>
                                  ) : null}
                                  <a href={downloadHref} download className="chat-attachment-download mt-2" aria-label={`Download ${message.attachment_name ?? "shared file"}`}>
                                    <ChatIcon name="download" size={15} /> Download
                                  </a>
                                </div>
                              )}
                            </>
                          )}
                          <div className={`chat-message-meta mt-1 flex items-center justify-end gap-2 text-[10px] ${own ? "text-white/70" : "text-[#9690AF]"}`}>
                            {message.edited_at && !message.deleted_at && <span>Edited</span>}
                            <time>{new Date(message.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>
                            {own && selectedConversation.conversation_type === "direct" && (
                              <span
                                className={`chat-delivery-status ${message.deliveryStatus === "read" ? "is-read" : (message.deliveryStatus === "delivered" || message.deliveryStatus === "received") ? "is-delivered" : "is-sent"}`}
                                title={message.deliveryStatus === "read" ? "Read" : (message.deliveryStatus === "delivered" || message.deliveryStatus === "received") ? "Delivered" : "Sent"}
                                aria-label={`Message ${message.deliveryStatus === "read" ? "read" : (message.deliveryStatus === "delivered" || message.deliveryStatus === "received") ? "delivered" : "sent"}`}
                              >{message.deliveryStatus === "read" || message.deliveryStatus === "delivered" || message.deliveryStatus === "received" ? "✓✓" : "✓"}</span>
                            )}
                          </div>
                        </div>
                        <div className={`chat-message-tools mt-1 flex flex-wrap items-center gap-1 ${own ? "justify-end" : "justify-start"}`}>
                          {message.reactions?.map((item) => (
                            <button
                              key={item.reaction}
                              type="button"
                              disabled={reactionBusyKey === `${message.id}:${item.reaction}` || Boolean(message.deleted_at)}
                              aria-pressed={item.reactedByMe}
                              aria-label={`${item.reaction}, ${item.count} reactions`}
                              onClick={() => void toggleReaction(message, item.reaction)}
                              className={`rounded-full border px-2 py-1 text-xs transition disabled:opacity-50 ${item.reactedByMe ? "border-[#A59DED] bg-[#EEEAFE] text-[#4035A5]" : "border-[#E8E5FA] bg-white text-[#514B68] hover:bg-[#F7F6FD]"}`}
                            >
                              {customEmojis.find((emoji) => emoji.id === item.reaction) ? (
                                <><span className="inline-block align-middle"><EmojiImage src={customEmojis.find((emoji) => emoji.id === item.reaction)!.image_url} size="h-5 w-5" /></span> {item.count}</>
                              ) : `${item.reaction} ${item.count}`}
                            </button>
                          ))}
                          {!message.deleted_at && (
                            <details className="group relative">
                              <summary aria-label="Add a reaction" className="flex h-7 w-8 cursor-pointer list-none items-center justify-center rounded-full border border-[#E8E5FA] bg-white text-sm text-[#6D6590] hover:bg-[#F7F6FD]">☺</summary>
                              <div className={`absolute bottom-full z-10 mb-2 flex max-h-60 max-w-80 flex-wrap gap-1 overflow-y-auto rounded-xl border border-[#E8E5FA] bg-white p-2 shadow-lg ${own ? "right-0" : "left-0"}`}>
                                {reactionOptions.map((reaction) => (
                                  <button
                                    key={reaction}
                                    type="button"
                                    disabled={reactionBusyKey === `${message.id}:${reaction}`}
                                    aria-label={`React with ${reaction}`}
                                    onClick={() => void toggleReaction(message, reaction)}
                                    className="rounded-lg p-1.5 text-lg hover:bg-[#F0EEFF] disabled:opacity-50"
                                  >
                                    {reaction}
                                  </button>
                                ))}
                                {customEmojis.map((emoji) => (
                                  <button key={emoji.id} type="button" disabled={reactionBusyKey === `${message.id}:${emoji.id}`} aria-label={`React with ${emoji.name}`} title={`:${emoji.name}:`} onClick={() => void toggleReaction(message, emoji.id)} className="rounded-lg p-1.5 hover:bg-[#F0EEFF] disabled:opacity-50">
                                    <EmojiImage src={emoji.image_url} />
                                  </button>
                                ))}
                                <button type="button" onClick={() => setEmojiPickerTarget({ kind: "reaction", message })} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-[#5143C9] hover:bg-[#F0EEFF]">More…</button>
                                <button type="button" onClick={() => { setEmojiError(""); setEmojiDialogOpen(true); }} className="rounded-lg px-2 py-1.5 text-sm font-semibold text-[#5143C9] hover:bg-[#F0EEFF]" aria-label="Create a custom emoji">＋</button>
                              </div>
                            </details>
                          )}
                        </div>
                        {isEditing ? (
                          <div className="mt-2 flex justify-end gap-2 text-xs">
                            <button type="button" onClick={() => { setEditingMessageId(""); setEditDraft(""); }} className="rounded-lg px-2 py-1 font-semibold text-[#746E92] hover:bg-[#F0EEFF]">Cancel</button>
                            <button type="button" disabled={busy || !editDraft.trim()} onClick={() => void saveMessageEdit(message.id)} className="rounded-lg bg-[#5B4BDB] px-3 py-1 font-semibold text-white disabled:opacity-50">Save edit</button>
                          </div>
                        ) : (!message.deleted_at || canManage) && (
                          <div className="mt-1 flex justify-end gap-2 text-[11px]">
                            {!message.deleted_at && <button type="button" disabled={busy} onClick={() => setReplyTargetId(message.id)} className="rounded-md px-2 py-1 font-semibold text-[#746E92] hover:bg-[#F0EEFF] disabled:opacity-50">Reply</button>}
                            {canManage && <>
                              <button type="button" disabled={busy} onClick={() => { setEditingMessageId(message.id); setEditDraft(message.body); }} className="rounded-md px-2 py-1 font-semibold text-[#746E92] hover:bg-[#F0EEFF] disabled:opacity-50">Edit</button>
                              <button type="button" disabled={busy} onClick={() => void deleteMessage(message.id)} className="rounded-md px-2 py-1 font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50">Delete</button>
                            </>}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
              <form onSubmit={sendMessage} className="chat-composer border-t border-[#EEEAFB] bg-white p-4 sm:px-7 sm:py-5">
                {error && <p role="alert" className="mb-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
                {storyReplyTargetId && (
                  <div className="mb-3 flex items-center gap-3 rounded-xl border-l-2 border-[#C76BD8] bg-[#F9F2FC] px-3 py-2">
                    <p className="min-w-0 flex-1 truncate text-xs font-semibold text-[#755180]">Replying to {storyReplyContact ? `@${storyReplyContact.chatter_tag ?? storyReplyContact.display_name}` : "a status"}</p>
                    <button
                      type="button"
                      onClick={() => {
                        const prefix = storyReplyContact ? `Replying to @${storyReplyContact.chatter_tag ?? storyReplyContact.display_name}'s status: ` : "";
                        if (prefix) setDraft((current) => current.startsWith(prefix) ? current.slice(prefix.length) : current);
                        setStoryReplyTargetId("");
                      }}
                      aria-label="Remove status reply target"
                      className="rounded-md px-2 py-1 text-[#755180] hover:bg-white"
                    >×</button>
                  </div>
                )}
                {replyTarget && (
                  <div className="mb-3 flex items-center gap-3 rounded-xl border-l-2 border-[#8F85E8] bg-[#F7F6FD] px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-[#655C96]">
                        Replying to {replyTarget.sender_id === user?.id ? "your message" : replyTarget.sender_display_name ?? "message"}
                      </p>
                      <p className="truncate text-xs text-[#746E92]">{replyTarget.body}</p>
                    </div>
                    <button type="button" onClick={() => setReplyTargetId("")} aria-label="Cancel reply" className="rounded-md px-2 py-1 text-sm text-[#746E92] hover:bg-white">×</button>
                  </div>
                )}
                {attachmentFile && <div className="chat-attachment-pending mb-3 flex items-center gap-3 rounded-xl px-3 py-2 text-sm"><span className="chat-attachment-pending-icon"><ChatIcon name={attachmentFile.type.startsWith("audio/") ? "mic" : "feed"} size={17} /></span><span className="min-w-0 flex-1 truncate">{attachmentFile.type.startsWith("audio/") ? "Voice note ready" : attachmentFile.name} · {(attachmentFile.size / 1024 / 1024).toFixed(1)} MB</span><button type="button" onClick={() => { setAttachmentFile(null); if (attachmentInputRef.current) attachmentInputRef.current.value = ""; }} className="rounded-lg px-2 py-1 text-[#aab5b2] hover:bg-white/10" aria-label="Remove attached file">×</button></div>}
                {attachmentFile?.type.startsWith("audio/") && audioAttachmentUrl && <audio src={audioAttachmentUrl} controls aria-label="Preview voice note before sending" className="chat-audio-preview mb-3" />}
                {recordingVoice && <div className="chat-recording-indicator" role="status"><span className="chat-recording-dot" /> Recording voice note · {Math.floor(voiceRecordingSeconds / 60).toString().padStart(2, "0")}:{(voiceRecordingSeconds % 60).toString().padStart(2, "0")}<button type="button" onClick={stopVoiceRecording}>Stop and attach</button></div>}
                {composerToolsOpen && <div className="chat-composer-tools" role="group" aria-label="More chat actions">
                  <label className="chat-tool-button cursor-pointer"><ChatIcon name="feed" size={16} /> Attach file<input ref={attachmentInputRef} type="file" accept={viewOnceMode ? "image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm" : undefined} className="sr-only" onChange={(event) => chooseAttachment(event.target.files?.[0])} /></label>
                  <button type="button" onClick={() => { setEmojiPickerTarget({ kind: "compose" }); setComposerToolsOpen(false); }} className="chat-tool-button"><ChatIcon name="status" size={16} /> Emojis</button>
                  <button type="button" onClick={() => { setEventError(""); setEventStartsAt(localDateTime(Date.now() + 24 * 60 * 60 * 1000)); setEventDialogOpen(true); setComposerToolsOpen(false); }} className="chat-tool-button"><ChatIcon name="feed" size={16} /> Create event</button>
                  <button type="button" onClick={() => { setEmojiPickerTarget({ kind: "sticker" }); setComposerToolsOpen(false); }} disabled={busy} className="chat-tool-button"><ChatIcon name="status" size={16} /> Stickers</button>
                  <button type="button" onClick={() => stickerFileInputRef.current?.click()} disabled={busy} className="chat-tool-button"><ChatIcon name="feed" size={16} /> Make a sticker</button>
                  <input ref={stickerFileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" className="sr-only" onChange={(event) => { void prepareStickerFile(event.target.files?.[0]); event.currentTarget.value = ""; }} />
                  <button type="button" disabled={busy} onClick={() => { shareLocation(); setComposerToolsOpen(false); }} className="chat-tool-button"><ChatIcon name="status" size={16} /> Share location</button>
                  <button type="button" disabled={busy} onClick={() => { setError(""); setShareContactOpen(true); setComposerToolsOpen(false); }} className="chat-tool-button"><ChatIcon name="people" size={16} /> Share a contact</button>
                  <button type="button" disabled={busy} aria-pressed={viewOnceMode} onClick={() => { setViewOnceMode((current) => !current); setComposerToolsOpen(false); }} className={`chat-tool-button ${viewOnceMode ? "is-selected" : ""}`}><ChatIcon name="status" size={16} /> {viewOnceMode ? "View once on" : "View once"}</button>
                </div>}
                {viewOnceMode && <p className="mb-2 text-xs text-[#72caa5]" role="status">The next text, image, or video can be opened once and expires after 7 days.</p>}
                <div className="chat-input-wrap flex items-end gap-3 rounded-2xl border border-[#E5E1F4] bg-[#FCFBFF] p-2 focus-within:border-[#A59DED]">
                  <button type="button" onClick={() => setComposerToolsOpen((open) => !open)} aria-label={composerToolsOpen ? "Close chat actions" : "More chat actions"} aria-expanded={composerToolsOpen} className="chat-compose-more"><ChatIcon name={composerToolsOpen ? "close" : "plus"} size={20} /></button>
                  <textarea rows={1} maxLength={4000} value={draft} onChange={(event) => {
                    const nextDraft = event.target.value;
                    setDraft(nextDraft);
                    if (!selectedId) return;
                    if (!nextDraft.trim()) {
                      typingLastSentAtRef.current = 0;
                      void api(`/api/v1/conversations/${selectedId}/typing`, { method: "POST", body: JSON.stringify({ typing: false }) }).catch(() => undefined);
                    } else if (Date.now() - typingLastSentAtRef.current > 1500) {
                      typingLastSentAtRef.current = Date.now();
                      void api(`/api/v1/conversations/${selectedId}/typing`, { method: "POST", body: JSON.stringify({ typing: true }) }).catch(() => undefined);
                    }
                  }} onBlur={() => {
                    if (selectedId) void api(`/api/v1/conversations/${selectedId}/typing`, { method: "POST", body: JSON.stringify({ typing: false }) }).catch(() => undefined);
                  }} placeholder="Write a message…" aria-label="Write a message" className="chat-input max-h-32 min-h-11 flex-1 resize-y bg-transparent px-3 py-3 text-sm outline-none" />
                  <button type="button" disabled={busy || viewOnceMode} onClick={() => recordingVoice ? stopVoiceRecording() : void startVoiceRecording()} aria-label={recordingVoice ? "Stop voice note recording" : "Record a voice note"} title={viewOnceMode ? "Voice notes are not available in view-once mode" : "Record a voice note"} className={`chat-voice-button ${recordingVoice ? "is-recording" : ""}`}><ChatIcon name="mic" size={18} /></button>
                  <button type="submit" disabled={busy || (!draft.trim() && !attachmentFile)} aria-label="Send message" title="Send message" className="chat-send-button mb-0.5 flex items-center justify-center text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-40"><ChatIcon name="send" size={19} /></button>
                </div>
                <p className="mt-2 text-right text-[10px] text-[#A19BB8]">{viewOnceMode ? "View-once content is removed after each recipient opens it." : "Messages are saved to your Chatterbox conversation."}</p>
              </form>
            </>
          ) : panel === "kyle" ? (
            <KyleHub key={panel} />
          ) : panel === "channels" ? (
            <ChannelsHub key={panel} currentUserId={user?.id ?? ""} />
          ) : panel === "feed" || panel === "profile" || panel === "calls" ? (
            <SocialHub
              key={panel}
              view={panel}
              currentUserId={user?.id ?? ""}
              profile={profile}
              onEditProfile={() => { setProfileError(""); setProfileDialogOpen(true); }}
              onSignOut={() => void signOut()}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-[2rem] bg-[#F0EEFF] text-4xl text-[#6659D9]">✦</div>
              <h1 className="mt-6 text-2xl font-bold">Your space to connect</h1>
              <p className="mt-3 max-w-md text-sm leading-6 text-[#817A9D]">Pick a conversation or find a contact to start a private chat. Your messages appear here.</p>
              <button type="button" onClick={() => setPanel("people")} className="mt-6 rounded-xl bg-[#5B4BDB] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#4939C9]">Find people</button>
            </div>
          )}
          {conversationControls.incognitoMode && <SensitiveWatermark label={watermarkLabel} />}
          {sensitiveScreen && sensitiveScreenObscured && (
            <div className="chat-sensitive-cover" role="status">
              <strong>{openedViewOnceContent ? "View-once content hidden" : "Incognito chat hidden"}</strong>
              <span>Return to Chatterbox to continue.</span>
            </div>
          )}
        </section>
        {user && <CallManager currentUserId={user.id} conversations={conversations} selectedConversation={selectedConversation} />}
      </div>

      {shareContactOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShareContactOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="share-contact-title" className="max-h-[min(82vh,640px)] w-full max-w-md overflow-hidden rounded-3xl border border-[#303a3c] bg-[#171e20] text-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-[#303a3c] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#a99fff]">Share in chat</p><h2 id="share-contact-title" className="mt-1 text-lg font-bold">Share a phone contact</h2></div><button type="button" onClick={() => setShareContactOpen(false)} aria-label="Close contact picker" className="rounded-lg px-3 py-2 text-lg text-[#bbc4c2] hover:bg-white/5">×</button></header>
            <div className="max-h-[60vh] space-y-4 overflow-y-auto p-5">
              <p className="text-xs leading-5 text-[#9aa5a2]">Choose a contact from your phone or enter their details. Only the name and number you select will be shared in this chat.</p>
              <button type="button" onClick={() => void pickPhoneContact()} disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#43504b] bg-[#202a26] px-4 text-sm font-semibold text-[#dce9e1] hover:bg-[#26342e] disabled:opacity-50"><ChatIcon name="people" size={18} className="text-[#9be3c1]" /> Choose from phone contacts</button>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-[#c3ceca]">Name<input value={phoneContactName} onChange={(event) => setPhoneContactName(event.target.value)} maxLength={120} autoComplete="name" placeholder="Contact name" className="mt-1.5 w-full rounded-xl border border-[#394345] bg-[#111817] px-3 py-3 text-sm font-normal text-white outline-none focus:border-[#8e7df0]" /></label>
                <label className="text-xs font-semibold text-[#c3ceca]">Mobile number<input value={phoneContactNumber} onChange={(event) => setPhoneContactNumber(event.target.value)} maxLength={40} type="tel" autoComplete="tel" placeholder="+260 …" className="mt-1.5 w-full rounded-xl border border-[#394345] bg-[#111817] px-3 py-3 text-sm font-normal text-white outline-none focus:border-[#8e7df0]" /></label>
              </div>
              {error && <p role="alert" className="rounded-xl border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">{error}</p>}
              <button type="button" onClick={() => void sharePhoneContact()} disabled={busy || !phoneContactName.trim() || !phoneContactNumber.trim()} className="w-full rounded-xl bg-[#6554df] px-4 py-3 text-sm font-bold text-white disabled:opacity-45">{busy ? "Sharing…" : "Share number"}</button>
              {contacts.length > 0 && <details className="rounded-xl border border-[#303a3c] px-3 py-2.5"><summary className="cursor-pointer text-xs font-semibold text-[#cbd4d1]">Or share a Chatterbox contact</summary><div className="mt-2 max-h-40 overflow-y-auto">
                {contacts.map((contact) => <button key={contact.user_id} type="button" disabled={busy} onClick={() => void shareContact(contact)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-white/5 disabled:opacity-50"><Avatar name={contact.display_name} src={contact.avatar_url ?? undefined} size="sm" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{contact.display_name}</span><span className="block truncate text-xs text-[#9aa5a2]">@{contact.chatter_tag}</span></span><span className="text-xs font-semibold text-[#bbb2ff]">Share</span></button>)}
              </div></details>}
            </div>
          </section>
        </div>
      )}

      {stickerMediaOpen && stickerMediaFile && stickerMediaUrl && (
        <div className="fixed inset-0 z-[76] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setStickerMediaOpen(false); setStickerMediaFile(null); setStickerMediaUrl(""); } }}>
          <section role="dialog" aria-modal="true" aria-labelledby="sticker-maker-title" className="w-full max-w-md overflow-hidden rounded-3xl border border-[#303a3c] bg-[#171e20] text-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-[#303a3c] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9be3c1]">Sticker maker</p><h2 id="sticker-maker-title" className="mt-1 text-lg font-bold">Preview your sticker</h2></div><button type="button" onClick={() => { setStickerMediaOpen(false); setStickerMediaFile(null); setStickerMediaUrl(""); }} aria-label="Close sticker maker" className="rounded-lg px-3 py-2 text-lg text-[#bbc4c2] hover:bg-white/5">×</button></header>
            <div className="p-5">
              <div className="flex min-h-56 items-center justify-center rounded-2xl bg-[#101617] p-4">
                {stickerMediaFile.type.startsWith("video/") ? <video src={stickerMediaUrl} autoPlay loop muted playsInline className="max-h-72 max-w-full rounded-xl object-contain" /> : (
                  // eslint-disable-next-line @next/next/no-img-element -- Sticker previews are local object URLs.
                  <img src={stickerMediaUrl} alt="Sticker preview" className="max-h-72 max-w-full rounded-xl object-contain" />
                )}
              </div>
              <p className="mt-4 text-xs leading-5 text-[#9aa5a2]">Images send as still stickers. Videos up to 10 seconds loop as animated stickers in chat.</p>
              {error && <p role="alert" className="mt-3 rounded-xl border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">{error}</p>}
              <div className="mt-5 flex gap-3"><button type="button" onClick={() => { setStickerMediaOpen(false); setStickerMediaFile(null); setStickerMediaUrl(""); }} className="flex-1 rounded-xl border border-[#394345] px-4 py-3 text-sm font-semibold text-[#dce5e2]">Cancel</button><button type="button" onClick={() => void sendStickerMedia()} disabled={busy} className="flex-1 rounded-xl bg-[#6554df] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy ? "Sending…" : "Send sticker"}</button></div>
            </div>
          </section>
        </div>
      )}

      {storyComposerOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#201A4B]/50 p-4" role="presentation">
          <form
            onSubmit={createStory}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-story-title"
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#796FE0]">A little moment</p>
                <h2 id="create-story-title" className="mt-2 text-2xl font-bold">Add to your status</h2>
              </div>
              <button type="button" onClick={() => setStoryComposerOpen(false)} aria-label="Close status composer" className="rounded-lg px-3 py-2 text-lg text-[#746E92] hover:bg-[#F3F1FC]">×</button>
            </div>
            <label className="mt-6 block text-sm font-semibold">
              Text
              <textarea
                maxLength={280}
                value={storyCaption}
                onChange={(event) => setStoryCaption(event.target.value)}
                placeholder="What are you up to?"
                className="mt-2 min-h-28 w-full resize-y rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal leading-6 outline-none focus:border-[#5B4BDB] focus:ring-2 focus:ring-[#5B4BDB]/15"
              />
              <span className="mt-1 block text-right text-xs font-normal text-[#8A84A6]">{storyCaption.length}/280</span>
            </label>
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-dashed border-[#CFC8F5] p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F0EEFF] text-xl">▧</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{storyFile?.name ?? "Photo or short video"}</p>
                <p className="mt-1 text-xs text-[#8A84A6]">JPG, PNG, WebP, AVIF, MP4 or WebM · up to 10 MB</p>
              </div>
              {storyFile && <button type="button" onClick={() => { setStoryFile(null); if (storyFileInputRef.current) storyFileInputRef.current.value = ""; }} className="text-xs font-semibold text-[#6558D2]">Remove</button>}
              <input
                ref={storyFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  if (!file) return;
                  if (!allowedStoryMediaTypes.has(file.type) || file.size < 1 || file.size > maximumStoryMediaSize) {
                    setStoryFile(null);
                    setStoryError("Choose a JPG, PNG, WebP, AVIF, MP4, or WebM file up to 10 MB.");
                    event.target.value = "";
                    return;
                  }
                  setStoryError("");
                  setStoryFile(file);
                }}
              />
              <button type="button" onClick={() => storyFileInputRef.current?.click()} className="shrink-0 rounded-lg bg-[#EEEAFE] px-3 py-2 text-xs font-semibold text-[#5143C9] hover:bg-[#E4E0FF]">Choose</button>
            </div>
            <label className="mt-4 block text-sm font-semibold">
              Who can see this status?
              <select value={storyAudienceMode} onChange={(event) => { setStoryAudienceMode(event.target.value as "default" | "everyone" | "selected"); setStoryRecipientIds([]); }} className="mt-2 w-full rounded-xl border border-[#DDD7FF] bg-white px-3 py-3 font-normal outline-none focus:border-[#5B4BDB]">
                <option value="default">Use my saved status privacy</option>
                <option value="everyone">Everyone on Chatterbox</option>
                <option value="selected">Selected followers</option>
              </select>
            </label>
            {storyAudienceMode === "selected" && <div className="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[#E5E1F4] p-2">
              {storyFollowers.length === 0 ? <p className="p-2 text-xs text-[#8A84A6]">{storyError ? "Could not load followers." : storyFollowersLoaded ? "You do not have followers yet." : "Loading your followers…"}</p> : storyFollowers.map((follower) => <label key={follower.user_id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-[#F7F6FD]"><input type="checkbox" checked={storyRecipientIds.includes(follower.user_id)} disabled={!storyRecipientIds.includes(follower.user_id) && storyRecipientIds.length >= 200} onChange={(event) => setStoryRecipientIds((current) => event.target.checked ? [...current, follower.user_id] : current.filter((id) => id !== follower.user_id))} className="accent-[#5B4BDB]" /><Avatar name={follower.display_name} src={follower.avatar_url ?? undefined} size="sm" /><span className="min-w-0 flex-1 truncate text-xs font-semibold">{follower.display_name}</span><span className="truncate text-[10px] text-[#8A84A6]">@{follower.chatter_tag}</span></label>)}
            </div>}
            <p className="mt-3 text-xs text-[#8A84A6]">{storyAudienceMode === "everyone" ? "Everyone with a Chatterbox account can see this." : storyAudienceMode === "selected" ? `Visible to ${storyRecipientIds.length} selected follower${storyRecipientIds.length === 1 ? "" : "s"}.` : `${storyVisibilityDescription} Statuses expire after 24 hours.`} {storyAudienceMode !== "default" && "Statuses expire after 24 hours."}</p>
            {storyError && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{storyError}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" disabled={storyBusy} onClick={() => setStoryComposerOpen(false)} className="rounded-xl border border-[#DDD7FF] px-4 py-2.5 text-sm font-semibold text-[#615A7C]">Cancel</button>
              <button type="submit" disabled={storyBusy || (!storyCaption.trim() && !storyFile) || (storyAudienceMode === "selected" && storyRecipientIds.length === 0)} className="rounded-xl bg-[#5B4BDB] px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{storyBusy ? "Posting…" : "Post status"}</button>
            </div>
          </form>
        </div>
      )}

      {storyViewerUserId && viewingStory && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#110F19]/90 p-3 sm:p-6" role="presentation" onClick={() => setStoryViewerUserId("")}>
          <section role="dialog" aria-modal="true" aria-label={`${viewingAuthorName}'s status`} onClick={(event) => event.stopPropagation()} className="relative flex h-[min(88vh,760px)] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-[#211D2A] text-white shadow-2xl">
            <div className="absolute left-3 right-3 top-3 z-10 flex gap-1" aria-hidden="true">
              {viewingGroup?.stories.map((story, index) => <span key={story.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30"><span className={`block h-full rounded-full ${index <= storyViewerIndex ? "bg-white" : "bg-transparent"}`} /></span>)}
            </div>
            <header className="absolute left-0 right-0 top-5 z-10 flex items-center gap-3 bg-gradient-to-b from-black/60 to-transparent px-4 pb-8 pt-3">
              <Avatar name={viewingAuthorName} src={storyViewerUserId === user?.id ? profile?.avatar_url ?? undefined : viewingStory.author_avatar_url ?? viewingContact?.avatar_url ?? undefined} size="sm" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{viewingAuthorName}</p><p className="text-[11px] text-white/70">Expires {new Date(viewingStory.expires_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p></div>
              <button type="button" onClick={() => setStoryViewerUserId("")} aria-label="Close status viewer" className="rounded-full bg-black/30 px-3 py-1.5 text-lg leading-none text-white hover:bg-black/50">×</button>
            </header>
            <div className="relative flex min-h-0 flex-1 items-center justify-center bg-[radial-gradient(ellipse_at_top,#4D3D77_0%,#211D2A_70%)] px-6 py-20">
              {viewingStory.media_url && isPreviewableImage(viewingStory.media_mime_type) ? (
                // eslint-disable-next-line @next/next/no-img-element -- Story media uses an authenticated, expiring Supabase URL.
                <img src={viewingStory.media_url} alt="" className="max-h-full max-w-full rounded-xl object-contain" />
              ) : viewingStory.media_url && isPreviewableVideo(viewingStory.media_mime_type) ? (
                <video src={viewingStory.media_url} controls autoPlay playsInline className="max-h-full max-w-full rounded-xl" />
              ) : viewingStory.caption ? (
                <p className="max-w-sm whitespace-pre-wrap break-words text-center text-2xl font-semibold leading-relaxed sm:text-3xl">{viewingStory.caption}</p>
              ) : (
                <p className="text-center text-sm text-white/75">This media is no longer available.</p>
              )}
              <button type="button" onClick={showPreviousStory} aria-label="Previous status" className="absolute left-3 top-1/2 z-[1] flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-2xl text-white shadow hover:bg-black/55">‹</button>
              <button type="button" onClick={showNextStory} aria-label="Next status" className="absolute right-3 top-1/2 z-[1] flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-2xl text-white shadow hover:bg-black/55">›</button>
            </div>
            <footer className="border-t border-white/10 bg-[#211D2A] px-4 py-3">
              <div className="flex min-h-10 items-center gap-3">
                <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm text-white/90">{viewingStory.media_url ? viewingStory.caption : ""}</p>
                {storyViewerUserId === user?.id ? (
                  <button type="button" disabled={storyBusy} onClick={() => void deleteStory(viewingStory)} className="shrink-0 rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50">Delete</button>
                ) : (
                  <button type="button" onClick={() => replyToStory(viewingStory)} className="shrink-0 rounded-full border border-white/30 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10">Reply in chat</button>
                )}
              </div>
              {storyViewerUserId === user?.id ? (
                <div className="mt-2">
                  <button type="button" onClick={() => setStoryViewersOpenForId((openId) => openId === viewingStory.id ? "" : viewingStory.id)} aria-expanded={storyViewersOpen} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-white/85 hover:bg-white/10">
                    👁 {viewingStory.viewer_count ?? 0} {viewingStory.viewer_count === 1 ? "view" : "views"} · {viewingStory.reactions.length} {viewingStory.reactions.length === 1 ? "reaction" : "reactions"}
                  </button>
                  {storyViewersOpen && (
                    <div className="mt-2 max-h-36 space-y-2 overflow-y-auto rounded-xl bg-white/5 p-3">
                      <h3 className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/60">Seen by</h3>
                      {viewingStory.viewers.length === 0 ? (
                        <p className="text-xs text-white/65">No views yet.</p>
                      ) : viewingStory.viewers.map((view) => {
                        const contact = contacts.find((item) => item.user_id === view.viewer_id);
                        return (
                          <div key={view.viewer_id} className="flex items-center gap-2">
                            <Avatar name={contact?.display_name ?? "Contact"} src={contact?.avatar_url ?? undefined} size="sm" />
                            <span className="min-w-0 flex-1 truncate text-xs font-medium">{contact?.display_name ?? "Contact"}</span>
                            <time className="text-[10px] text-white/55">{new Date(view.viewed_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>
                          </div>
                        );
                      })}
                      {viewingStory.reactions.length > 0 && (
                        <>
                          <h3 className="pt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white/60">Reactions</h3>
                          {viewingStory.reactions.map((reaction, index) => {
                            const contact = contacts.find((item) => item.user_id === reaction.reactor_id);
                            return <p key={`${reaction.reactor_id}-${index}`} className="text-xs text-white/80">{reaction.reaction} {contact?.display_name ?? "Contact"}</p>;
                          })}
                        </>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-8 gap-1" aria-label="React to this status">
                  {storyQuickReactions.map((reaction) => (
                    <button
                      key={reaction}
                      type="button"
                      disabled={storyReactionBusyId === viewingStory.id}
                      aria-label={`${viewingStory.my_reaction === reaction ? "Remove" : "React with"} ${reaction}`}
                      aria-pressed={viewingStory.my_reaction === reaction}
                      title={`${viewingStory.my_reaction === reaction ? "Remove" : "React with"} ${reaction}`}
                      onClick={() => void reactToStory(viewingStory, reaction)}
                      className={`rounded-xl py-1.5 text-xl transition disabled:opacity-50 ${viewingStory.my_reaction === reaction ? "bg-white/20 ring-1 ring-white/50" : "hover:bg-white/10"}`}
                    >
                      {reaction}
                    </button>
                  ))}
                </div>
              )}
            </footer>
          </section>
        </div>
      )}

      {groupDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#201A4B]/40 p-4" role="presentation">
          <form
            onSubmit={createGroup}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-group-title"
            className="flex max-h-[min(90vh,720px)] w-full max-w-lg flex-col rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#796FE0]">Bring people together</p>
                <h2 id="create-group-title" className="mt-2 text-2xl font-bold">Create a group chat</h2>
              </div>
              <button
                type="button"
                onClick={() => setGroupDialogOpen(false)}
                aria-label="Close group creation"
                className="rounded-lg px-3 py-2 text-lg text-[#746E92] hover:bg-[#F3F1FC]"
              >
                ×
              </button>
            </div>
            <label className="mt-6 block text-sm font-semibold">
              Group name
              <input
                required
                minLength={1}
                maxLength={80}
                value={groupTitle}
                onChange={(event) => setGroupTitle(event.target.value)}
                placeholder="Weekend plans"
                className="mt-2 w-full rounded-xl border border-[#DDD7FF] px-4 py-3 font-normal outline-none focus:border-[#5B4BDB] focus:ring-2 focus:ring-[#5B4BDB]/15"
              />
            </label>
            {groupError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{groupError}</p>}
            <div className="mt-5 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Choose contacts</h3>
              <span className="text-xs text-[#8A84A6]">{groupMemberIds.length}/49 selected</span>
            </div>
            <div className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto rounded-xl border border-[#EEEAFB] p-2">
              {contacts.map((contact) => {
                const checked = groupMemberIds.includes(contact.user_id);
                return (
                  <label key={contact.user_id} className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-[#F7F6FD]">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && groupMemberIds.length >= 49}
                      onChange={() => toggleGroupMember(contact.user_id)}
                      className="h-4 w-4 accent-[#5B4BDB]"
                    />
                    <Avatar name={contact.display_name} src={contact.avatar_url ?? undefined} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{contact.display_name}</span>
                      <span className="block truncate text-xs text-[#8A84A6]">@{contact.chatter_tag}</span>
                    </span>
                  </label>
                );
              })}
              {contacts.length === 0 && <p className="px-3 py-5 text-center text-sm text-[#8A84A6]">Add contacts before creating a group.</p>}
            </div>
            <p className="mt-2 text-xs text-[#8A84A6]">A group needs at least two accepted contacts. You’ll be added automatically.</p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setGroupDialogOpen(false)}
                className="rounded-xl border border-[#DDD7FF] px-4 py-2.5 text-sm font-semibold text-[#615A7C] hover:bg-[#F8F7FF]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || groupTitle.trim().length === 0 || groupMemberIds.length < 2}
                className="rounded-xl bg-[#5B4BDB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4939C9] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Creating…" : "Create group"}
              </button>
            </div>
          </form>
        </div>
      )}
      {openedViewOnceContent && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-[#050b0a]/85 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpenedViewOnceContent(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="view-once-title" className="chat-sensitive-surface relative flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#171e1c] text-white shadow-2xl">
            <header className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
              <div><h2 id="view-once-title" className="font-bold">View once</h2><p className="mt-1 text-xs text-white/60">Close this view to discard it.</p><p className="mt-2 text-xs text-amber-300">{nativeScreenProtectionAvailable ? "Android blocks system screenshots here. A separate camera can still photograph this screen." : "This browser cannot block screenshots. Use Chatterbox Secure for Android. A separate camera can still photograph this screen."}</p></div>
              <button type="button" aria-label="Close one-time content" onClick={() => setOpenedViewOnceContent(null)} className="rounded-lg px-3 py-2 text-xl text-white/70 hover:bg-white/10">×</button>
            </header>
            <div className="min-h-0 overflow-y-auto p-4 sm:p-6">
              {openedViewOnceContent.body && <p className="mb-4 whitespace-pre-wrap break-words text-sm leading-6">{openedViewOnceContent.body}</p>}
              {openedViewOnceContent.attachmentUrl && openedViewOnceContent.attachmentMimeType?.startsWith("image/") && (
                // eslint-disable-next-line @next/next/no-img-element -- One-time media uses a short-lived private storage URL.
                <img src={openedViewOnceContent.attachmentUrl} alt={openedViewOnceContent.attachmentName ?? "One-time image"} className="mx-auto max-h-[68dvh] max-w-full rounded-xl object-contain" />
              )}
              {openedViewOnceContent.attachmentUrl && openedViewOnceContent.attachmentMimeType?.startsWith("video/") && (
                <video src={openedViewOnceContent.attachmentUrl} controls controlsList="nodownload" disablePictureInPicture preload="metadata" className="mx-auto max-h-[68dvh] max-w-full rounded-xl" />
              )}
            </div>
            <SensitiveWatermark label={watermarkLabel} />
            {sensitiveScreenObscured && <div className="chat-sensitive-cover" role="status"><strong>View-once content hidden</strong><span>Return to Chatterbox to continue.</span></div>}
          </section>
        </div>
      )}
      {chatSettingsOpen && selectedConversation && user && (
        <ChatSettingsDialog
          key={`${selectedConversation.conversation_id}:${selectedConversation.title ?? ""}:${chatAppearance.accent_color}:${chatAppearance.background}:${conversationControls.muted}:${conversationControls.messageExpirySeconds}:${conversationControls.incognitoMode}`}
          conversation={selectedConversation}
          appearance={chatAppearance}
          controls={conversationControls}
          members={groupMembers}
          contacts={contacts}
          currentUserId={user.id}
          loadingError={chatSettingsError || conversationControlsError}
          appearanceNotice={appearancePersistenceState?.conversationId === selectedId && appearancePersistenceState.localOnly
            ? "Saved on this device; it will sync when appearance storage is available."
            : ""}
          onClose={() => setChatSettingsOpen(false)}
          onSaveAppearance={saveChatAppearance}
          onSaveTitle={saveGroupTitle}
          onAddMembers={addGroupMembers}
          onSetRole={setGroupMemberRole}
          onRemoveMember={removeGroupMember}
          onLeaveGroup={leaveGroup}
          onSaveBehavior={saveConversationBehavior}
          onSetMuted={setConversationMuted}
          onClearChat={clearConversationChat}
          onDeleteChat={archiveConversationChat}
        />
      )}
      {profileDetailsUserId && selectedConversation && (isViewingConversationContact || sharedContactProfileMessage) && (
        <ProfileDetailsDialog
          key={profileDetailsUserId}
          userId={profileDetailsUserId}
          fallbackName={isViewingConversationContact ? selectedConversation.other_display_name ?? "Contact" : typeof sharedContactProfileMessage?.metadata?.contactName === "string" ? sharedContactProfileMessage.metadata.contactName : "Shared contact"}
          fallbackTag={isViewingConversationContact ? selectedConversation.other_chatter_tag : typeof sharedContactProfileMessage?.metadata?.contactTag === "string" ? sharedContactProfileMessage.metadata.contactTag : null}
          fallbackAvatar={isViewingConversationContact ? selectedConversation.other_avatar_url : null}
          onClose={() => setProfileDetailsUserId("")}
        />
      )}
      {profileDialogOpen && profile && (
        <ProfileEditor
          profile={profile}
          busy={busy}
          error={profileError}
          now={now}
          onClose={() => setProfileDialogOpen(false)}
          onSave={saveProfile}
        />
      )}
      {eventDialogOpen && selectedId && (
        <EventCreator
          busy={busy}
          error={eventError}
          startsAt={eventStartsAt}
          minimumStartsAt={now === null ? undefined : localDateTime(now - 60 * 1000)}
          onStartsAtChange={setEventStartsAt}
          onClose={() => setEventDialogOpen(false)}
          onSave={createConversationEvent}
        />
      )}
      {emojiDialogOpen && (
        <CustomEmojiCreator
          busy={busy}
          error={emojiError}
          onClose={() => setEmojiDialogOpen(false)}
          onSave={createCustomEmoji}
        />
      )}
      {emojiPickerTarget && (
        <EmojiPicker
          customEmojis={customEmojis}
          purpose={emojiPickerTarget.kind === "sticker" ? "sticker" : "emoji"}
          onSelect={selectEmoji}
          onClose={() => setEmojiPickerTarget(null)}
          onCreateCustomEmoji={() => {
            setEmojiPickerTarget(null);
            setEmojiError("");
            setEmojiDialogOpen(true);
          }}
        />
      )}
    </main>
  );
}
