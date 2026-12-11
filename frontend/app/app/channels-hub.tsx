"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CHANNEL_MEDIA_BUCKET, channelImageObjectPath, MAX_CHANNEL_IMAGE_BYTES, MAX_CHANNEL_POST_IMAGES, MAX_CHANNEL_POST_MEDIA_BYTES } from "@/lib/channels/media";
import type { ChannelPostRow, ChannelRow } from "@/lib/supabase/database.types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { ChatIcon } from "./chat-icon";

type Channel = ChannelRow & {
  avatar_url: string | null;
  banner_url: string | null;
  is_owner: boolean;
  is_following: boolean;
};
type ChannelPost = ChannelPostRow & { image_urls: string[] };

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const maxCarouselImages = MAX_CHANNEL_POST_IMAGES;

async function channelApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    ...init,
    headers: { ...(init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  const result = await response.json().catch(() => ({})) as { error?: string; message?: string };
  if (!response.ok) throw new Error(result.message ?? result.error ?? "We could not complete that action.");
  return result as T;
}

async function uploadChannelFile(ownerId: string, channelId: string, stem: string, file: File) {
  const path = channelImageObjectPath(ownerId, channelId, stem, file);
  const { error } = await createSupabaseBrowserClient().storage.from(CHANNEL_MEDIA_BUCKET).upload(path, file, {
    contentType: file.type,
    cacheControl: "3600",
    upsert: false,
  });
  if (error) {
    const details = error.message?.trim() || "Supabase Storage returned an unknown error.";
    const status = error.statusCode ? ` (HTTP ${error.statusCode})` : "";

    if (error.statusCode === "413" || /maximum allowed size|file size|payload too large/i.test(details)) {
      throw new Error(`${file.name} could not be uploaded because it exceeds the channel image size limit of 10 MB.`);
    }
    if (/row-level security|permission denied|not authorized|unauthorized/i.test(details)) {
      throw new Error(`Supabase Storage rejected ${file.name}${status}: ${details}. Check that the channel upload policies are active.`);
    }
    if (/bucket not found|no such bucket/i.test(details)) {
      throw new Error("The channel-media storage bucket is missing from Supabase. Apply the channel media migration, then retry.");
    }
    if (/failed to fetch|network|timeout|load failed/i.test(details)) {
      throw new Error(`The upload connection failed for ${file.name}. Check your connection and retry. (${details})`);
    }

    throw new Error(`Could not upload ${file.name}${status}: ${details}`);
  }
  return path;
}

function ChannelAvatar({ channel, size = "h-14 w-14" }: { channel: Channel; size?: string }) {
  return <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#151c1d] bg-gradient-to-br from-[#7164e8] to-[#278c6f] text-xl font-bold text-white ${size}`}>
    {channel.name.slice(0, 1).toUpperCase()}
    {channel.avatar_url && <>
      {/* eslint-disable-next-line @next/next/no-img-element -- Channel profile images use signed storage URLs. */}
      <img src={channel.avatar_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
    </>}
  </span>;
}

function ChannelCarousel({ images, channelName }: { images: string[]; channelName: string }) {
  const [activeIndex, setActiveIndex] = useState(0);
  if (images.length === 0) return null;
  const selectedIndex = Math.min(activeIndex, images.length - 1);
  const move = (direction: -1 | 1) => setActiveIndex((current) => (current + direction + images.length) % images.length);

  return <div className="relative overflow-hidden rounded-2xl bg-[#0b1011]">
    {/* eslint-disable-next-line @next/next/no-img-element -- Channel post images use signed storage URLs. */}
    <img src={images[selectedIndex]} alt={`${channelName} post image ${selectedIndex + 1} of ${images.length}`} className="aspect-[4/3] w-full object-contain sm:aspect-[16/10]" />
    {images.length > 1 && <>
      <button type="button" onClick={() => move(-1)} aria-label="Previous image" className="absolute left-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-xl text-white hover:bg-black/80">‹</button>
      <button type="button" onClick={() => move(1)} aria-label="Next image" className="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-xl text-white hover:bg-black/80">›</button>
      <span className="absolute right-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-[10px] font-semibold text-white">{selectedIndex + 1} / {images.length}</span>
      <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5" role="group" aria-label="Choose post image">
        {images.map((_, index) => <button key={index} type="button" onClick={() => setActiveIndex(index)} aria-label={`Show image ${index + 1}`} aria-pressed={selectedIndex === index} className={`h-1.5 rounded-full transition-all ${selectedIndex === index ? "w-5 bg-white" : "w-1.5 bg-white/55"}`} />)}
      </div>
    </>}
  </div>;
}

export function ChannelsHub({ currentUserId }: { currentUserId: string }) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [channelPosts, setChannelPosts] = useState<ChannelPost[]>([]);
  const [filter, setFilter] = useState<"all" | "following" | "mine">("all");
  const [loading, setLoading] = useState(true);
  const [postsLoading, setPostsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"create" | "edit" | null>(null);
  const [channelName, setChannelName] = useState("");
  const [channelDescription, setChannelDescription] = useState("");
  const [channelAvatarFile, setChannelAvatarFile] = useState<File | null>(null);
  const [channelBannerFile, setChannelBannerFile] = useState<File | null>(null);
  const [postDraft, setPostDraft] = useState("");
  const [postImages, setPostImages] = useState<File[]>([]);
  const [editingPostId, setEditingPostId] = useState("");
  const postFileInputRef = useRef<HTMLInputElement>(null);

  async function refreshChannels() {
    const result = await channelApi<{ channels: Channel[] }>("/api/v1/channels");
    setChannels(result.channels);
  }

  useEffect(() => {
    let active = true;
    void channelApi<{ channels: Channel[] }>("/api/v1/channels").then((result) => {
      if (active) setChannels(result.channels);
    }).catch((loadError) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "We could not load channels.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function openChannel(channel: Channel) {
    setSelectedChannel(channel);
    setPostsLoading(true);
    setError("");
    try {
      const [channelResult, postResult] = await Promise.all([
        channelApi<{ channel: Channel }>(`/api/v1/channels/${channel.id}`),
        channelApi<{ posts: ChannelPost[] }>(`/api/v1/channels/${channel.id}/posts`),
      ]);
      setSelectedChannel(channelResult.channel);
      setChannelPosts(postResult.posts);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "We could not open that channel.");
    } finally {
      setPostsLoading(false);
    }
  }

  function openChannelDialog(mode: "create" | "edit") {
    setChannelName(mode === "edit" ? selectedChannel?.name ?? "" : "");
    setChannelDescription(mode === "edit" ? selectedChannel?.description ?? "" : "");
    setChannelAvatarFile(null);
    setChannelBannerFile(null);
    setError("");
    setDialog(mode);
  }

  async function saveChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !channelName.trim()) return;
    if (dialog === "create" && (!channelAvatarFile || !channelBannerFile)) {
      setError("Add a profile picture and a banner to create your channel.");
      return;
    }
    const selectedFiles = [channelAvatarFile, channelBannerFile].filter((file): file is File => Boolean(file));
    if (selectedFiles.some((file) => !allowedImageTypes.has(file.type) || file.size > MAX_CHANNEL_IMAGE_BYTES)) {
      setError("Use JPG, PNG, WebP, or AVIF images under 10 MB each.");
      return;
    }
    setBusy(true);
    setError("");
    let createdChannelId = "";
    const uploadedPaths: string[] = [];
    try {
      if (dialog === "edit" && selectedChannel) {
        const nextAvatarPath = channelAvatarFile ? await uploadChannelFile(currentUserId, selectedChannel.id, "avatar", channelAvatarFile) : undefined;
        if (nextAvatarPath) uploadedPaths.push(nextAvatarPath);
        const nextBannerPath = channelBannerFile ? await uploadChannelFile(currentUserId, selectedChannel.id, "banner", channelBannerFile) : undefined;
        if (nextBannerPath) uploadedPaths.push(nextBannerPath);
        const result = await channelApi<{ channel: Channel }>(`/api/v1/channels/${selectedChannel.id}`, {
          method: "PATCH",
          body: JSON.stringify({ name: channelName, description: channelDescription, ...(nextAvatarPath ? { avatar_path: nextAvatarPath } : {}), ...(nextBannerPath ? { banner_path: nextBannerPath } : {}) }),
        });
        setSelectedChannel(result.channel);
        setDialog(null);
      } else {
        const created = await channelApi<{ channel: Channel }>("/api/v1/channels", { method: "POST", body: JSON.stringify({ name: channelName, description: channelDescription }) });
        createdChannelId = created.channel.id;
        const avatarPath = await uploadChannelFile(currentUserId, created.channel.id, "avatar", channelAvatarFile!);
        uploadedPaths.push(avatarPath);
        const bannerPath = await uploadChannelFile(currentUserId, created.channel.id, "banner", channelBannerFile!);
        uploadedPaths.push(bannerPath);
        const result = await channelApi<{ channel: Channel }>(`/api/v1/channels/${created.channel.id}`, {
          method: "PATCH", body: JSON.stringify({ name: channelName, description: channelDescription, avatar_path: avatarPath, banner_path: bannerPath }),
        });
        setSelectedChannel(result.channel);
        setChannelPosts([]);
        setDialog(null);
      }
      void refreshChannels().catch(() => undefined);
    } catch (saveError) {
      if (uploadedPaths.length) {
        try { await createSupabaseBrowserClient().storage.from(CHANNEL_MEDIA_BUCKET).remove(uploadedPaths); } catch { /* The channel can still be edited and repaired. */ }
      }
      if (createdChannelId) await channelApi(`/api/v1/channels/${createdChannelId}`, { method: "DELETE" }).catch(() => undefined);
      setError(saveError instanceof Error ? saveError.message : "We could not save this channel.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleFollow(channel: Channel) {
    setBusy(true);
    setError("");
    const following = !channel.is_following;
    try {
      await channelApi(`/api/v1/channels/${channel.id}/follow`, { method: "POST", body: JSON.stringify({ following }) });
      setChannels((current) => current.map((item) => item.id === channel.id ? { ...item, is_following: following } : item));
      setSelectedChannel((current) => current?.id === channel.id ? { ...current, is_following: following } : current);
    } catch (followError) {
      setError(followError instanceof Error ? followError.message : "We could not update that follow.");
    } finally {
      setBusy(false);
    }
  }

  async function saveChannelPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedChannel || busy || (!postDraft.trim() && postImages.length === 0)) return;
    if (postImages.length > maxCarouselImages || postImages.some((file) => !allowedImageTypes.has(file.type) || file.size > MAX_CHANNEL_IMAGE_BYTES)
      || postImages.reduce((sum, file) => sum + file.size, 0) > MAX_CHANNEL_POST_MEDIA_BYTES) {
      setError("Choose up to 10 JPG, PNG, WebP, or AVIF images. Each image must be under 10 MB and the group under 50 MB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (editingPostId) {
        await channelApi(`/api/v1/channels/${selectedChannel.id}/posts/${editingPostId}`, {
          method: "PATCH", body: JSON.stringify({ body: postDraft }),
        });
      } else {
        const postId = crypto.randomUUID();
        const imagePaths: string[] = [];
        try {
          for (const [index, image] of postImages.entries()) {
            imagePaths.push(await uploadChannelFile(currentUserId, selectedChannel.id, `${postId}/image-${index + 1}`, image));
          }
          await channelApi(`/api/v1/channels/${selectedChannel.id}/posts`, { method: "POST", body: JSON.stringify({ id: postId, body: postDraft, image_paths: imagePaths }) });
        } catch (publishError) {
          if (imagePaths.length) await createSupabaseBrowserClient().storage.from(CHANNEL_MEDIA_BUCKET).remove(imagePaths);
          throw publishError;
        }
      }
      const result = await channelApi<{ posts: ChannelPost[] }>(`/api/v1/channels/${selectedChannel.id}/posts`);
      setChannelPosts(result.posts);
      setPostDraft("");
      setPostImages([]);
      setEditingPostId("");
      if (postFileInputRef.current) postFileInputRef.current.value = "";
    } catch (postError) {
      setError(postError instanceof Error ? postError.message : "We could not save this channel post.");
    } finally {
      setBusy(false);
    }
  }

  function addPostImages(files: File[]) {
    const availableSlots = maxCarouselImages - postImages.length;
    const incoming = files.slice(0, Math.max(0, availableSlots));
    if (incoming.some((file) => !allowedImageTypes.has(file.type) || file.size > MAX_CHANNEL_IMAGE_BYTES)) {
      setError("Use JPG, PNG, WebP, or AVIF images under 10 MB each.");
      return;
    }
    if (incoming.length < files.length) setError("A carousel can contain up to 10 images.");
    else setError("");
    setPostImages((current) => [...current, ...incoming]);
  }

  async function deleteChannelPost(postId: string) {
    if (!selectedChannel || !window.confirm("Remove this channel post? This cannot be undone.")) return;
    setBusy(true);
    setError("");
    try {
      await channelApi(`/api/v1/channels/${selectedChannel.id}/posts/${postId}`, { method: "DELETE" });
      setChannelPosts((current) => current.filter((post) => post.id !== postId));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "We could not remove that post.");
    } finally {
      setBusy(false);
    }
  }

  const visibleChannels = channels.filter((channel) => filter === "mine" ? channel.owner_id === currentUserId : filter === "following" ? channel.is_following : true);

  return <section className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#101617]" aria-label="Channels">
    <header className="flex flex-wrap items-center gap-3 border-b border-[#283133] px-5 py-4 sm:px-8">
      <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#9c91ff]">Chatterbox campus</p><h1 className="mt-1 text-xl font-bold text-[#eff4f2]">Channels</h1></div>
      {!selectedChannel && <button type="button" onClick={() => openChannelDialog("create")} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#7164e8] px-4 py-2 text-xs font-bold text-white hover:bg-[#5b4ed0]"><ChatIcon name="plus" size={16} /> Create channel</button>}
      {selectedChannel && <button type="button" onClick={() => { setSelectedChannel(null); setChannelPosts([]); setError(""); }} className="inline-flex items-center gap-2 rounded-xl border border-[#3a4143] px-3 py-2.5 text-xs font-semibold text-[#e7edeb] hover:bg-white/5"><ChatIcon name="back" size={16} /> All channels</button>}
    </header>

    {error && <p role="alert" className="mx-5 mt-4 rounded-xl border border-rose-900/50 bg-rose-950/30 px-4 py-3 text-sm text-rose-200 sm:mx-8">{error}</p>}

    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-7">
      {loading && <p className="py-12 text-center text-sm text-[#9ca7a4]">Loading channels…</p>}
      {!loading && !selectedChannel && <div className="mx-auto w-full max-w-4xl">
        <div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#9c91ff]">Campus communities</p><p className="mt-2 max-w-lg text-sm leading-6 text-[#9aa5a2]">Follow clubs, teams, campus groups, and projects. Each channel has its own page and photo posts.</p></div>
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter channels">{(["all", "following", "mine"] as const).map((value) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`rounded-full border px-4 py-2 text-xs font-semibold ${filter === value ? "border-[#6659ca] bg-[#39346b] text-white" : "border-[#374042] bg-[#1b2224] text-[#aeb8b5]"}`}>{value === "all" ? "Discover" : value === "following" ? "Following" : "My channels"}</button>)}</div>
        {visibleChannels.length === 0 ? <div className="rounded-3xl border border-dashed border-[#354043] px-5 py-14 text-center"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#292547] text-[#c9c1ff]"><ChatIcon name="channels" size={25} /></div><h2 className="mt-4 font-semibold text-white">{filter === "mine" ? "No channels yet" : filter === "following" ? "You are not following channels" : "Start a campus channel"}</h2><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#9aa5a2]">{filter === "following" ? "Follow a channel to see its updates here." : "Create a channel page for your group and share photo carousels with followers."}</p>{filter !== "following" && <button type="button" onClick={() => openChannelDialog("create")} className="mt-5 rounded-xl bg-[#7164e8] px-4 py-2.5 text-xs font-bold text-white">Create channel</button>}</div> : <div className="grid gap-4 sm:grid-cols-2">
          {visibleChannels.map((channel) => <article key={channel.id} className="overflow-hidden rounded-3xl border border-[#303a3c] bg-[#151c1d]">
            <button type="button" onClick={() => void openChannel(channel)} aria-label={`Open ${channel.name}`} className="relative block h-28 w-full overflow-hidden bg-gradient-to-br from-[#252049] via-[#1a2b30] to-[#1f4036] text-left">
              {channel.banner_url && <>
                {/* eslint-disable-next-line @next/next/no-img-element -- Channel banners use signed storage URLs. */}
                <img src={channel.banner_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
              </>}
              <span className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent" />
            </button>
            <div className="flex items-end gap-3 px-4 pb-4">
              <button type="button" onClick={() => void openChannel(channel)} aria-label={`Open ${channel.name}`} className="-mt-8 rounded-2xl"><ChannelAvatar channel={channel} size="h-16 w-16" /></button>
              <button type="button" onClick={() => void openChannel(channel)} className="min-w-0 flex-1 pb-1 text-left"><strong className="block truncate text-sm text-white">{channel.name}</strong><span className="mt-1 block truncate text-[11px] text-[#9aa5a2]">@{channel.slug}</span></button>
              <button type="button" disabled={busy} onClick={() => void (channel.is_owner ? openChannel(channel) : toggleFollow(channel))} className={`mb-1 rounded-xl border px-3 py-2 text-[11px] font-semibold ${channel.is_owner ? "border-[#41484a] text-white" : channel.is_following ? "border-[#395e4d] bg-[#1d4032] text-[#9de4bd]" : "border-[#6659ca] bg-[#39346b] text-white"}`}>{channel.is_owner ? "Manage" : channel.is_following ? "Following" : "Follow"}</button>
            </div>
            <p className="px-4 pb-4 text-xs leading-5 text-[#c5cfcb] line-clamp-2">{channel.description || "A Chatterbox campus community."}</p>
          </article>)}
        </div>}
      </div>}

      {!loading && selectedChannel && <div className="mx-auto w-full max-w-3xl">
        <header className="mb-5 overflow-hidden rounded-3xl border border-[#303a3c] bg-[#151c1d]">
          <div className="relative h-36 bg-gradient-to-br from-[#312b68] via-[#1b363a] to-[#285541] sm:h-52">
            {selectedChannel.banner_url && <>
              {/* eslint-disable-next-line @next/next/no-img-element -- Channel banners use signed storage URLs. */}
              <img src={selectedChannel.banner_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
            </>}
            <span className="absolute inset-0 bg-gradient-to-t from-[#151c1d]/75 via-transparent to-black/10" />
          </div>
          <div className="flex flex-wrap items-end gap-4 px-4 pb-5 sm:px-6">
            <div className="-mt-12 rounded-3xl"><ChannelAvatar channel={selectedChannel} size="h-24 w-24 sm:h-28 sm:w-28" /></div>
            <div className="min-w-0 flex-1 pb-1"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#aaa0ff]">Channel</p><h2 className="mt-1 break-words text-xl font-bold text-white sm:text-2xl">{selectedChannel.name}</h2><p className="mt-1 text-xs text-[#9aa5a2]">@{selectedChannel.slug}</p></div>
            {selectedChannel.is_owner ? <button type="button" onClick={() => openChannelDialog("edit")} className="mb-1 rounded-xl border border-[#41484a] px-3 py-2.5 text-xs font-semibold text-white hover:bg-white/5">Manage channel</button>
              : <button type="button" disabled={busy} onClick={() => void toggleFollow(selectedChannel)} className="mb-1 rounded-xl bg-[#7164e8] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{selectedChannel.is_following ? "Following" : "Follow channel"}</button>}
          </div>
          <p className="whitespace-pre-wrap border-t border-[#283133] px-4 py-4 text-sm leading-6 text-[#c8d1ce] sm:px-6">{selectedChannel.description || "This channel has not added a description yet."}</p>
        </header>

        {selectedChannel.is_owner && <form onSubmit={(event) => void saveChannelPost(event)} className="mb-5 rounded-2xl border border-[#303a3c] bg-[#151c1d] p-4 sm:p-5">
          <label className="block text-sm font-semibold text-white">{editingPostId ? "Edit channel post" : `Post to ${selectedChannel.name}`}<textarea value={postDraft} onChange={(event) => setPostDraft(event.target.value)} rows={3} maxLength={10000} placeholder="Share an update, add a caption, or post a photo carousel…" className="mt-3 w-full resize-y rounded-xl border border-[#374244] bg-[#101617] px-3 py-3 text-sm font-normal text-white outline-none focus:border-[#8d80ff]" /></label>
          {!editingPostId && <>
            <input ref={postFileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple className="sr-only" onChange={(event) => { addPostImages(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><button type="button" disabled={postImages.length >= maxCarouselImages || busy} onClick={() => postFileInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl border border-[#3a4143] px-3 py-2.5 text-xs font-semibold text-[#d4ddda] hover:bg-white/5 disabled:opacity-45"><ChatIcon name="feed" size={16} className="text-[#8ee1b8]" /> Add photos <span className="text-[#899491]">({postImages.length}/{maxCarouselImages})</span></button><span className="text-[10px] text-[#899491]">JPG, PNG, WebP, AVIF · 10 MB each</span></div>
            {postImages.length > 0 && <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{postImages.map((file, index) => <div key={`${file.name}-${index}`} className="flex min-w-0 items-center gap-2 rounded-xl border border-[#303a3c] bg-[#101617] p-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#24213b] text-[#c9c1ff]">{index + 1}</span><span className="min-w-0 flex-1 truncate text-[10px] text-[#c9d1cf]">{file.name}</span><button type="button" onClick={() => setPostImages((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove image ${index + 1}`} className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-black/40 text-white hover:bg-rose-900/70">×</button>
            </div>)}</div>}
          </>}
          <div className="mt-3 flex items-center justify-end gap-2">{editingPostId && <button type="button" onClick={() => { setEditingPostId(""); setPostDraft(""); }} className="rounded-lg px-3 py-2 text-xs text-[#aeb9b6]">Cancel</button>}<button type="submit" disabled={busy || (!postDraft.trim() && postImages.length === 0)} className="rounded-xl bg-[#7164e8] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-45">{busy ? "Publishing…" : editingPostId ? "Save changes" : "Publish post"}</button></div>
        </form>}

        {postsLoading ? <p className="py-12 text-center text-sm text-[#9ca7a4]">Loading channel posts…</p> : channelPosts.length === 0 ? <div className="rounded-2xl border border-dashed border-[#354043] py-12 text-center"><h3 className="font-semibold text-white">No posts yet</h3><p className="mt-2 text-sm text-[#9aa5a2]">{selectedChannel.is_owner ? "Share the first update or photo carousel with your followers." : "Check back soon for channel updates."}</p></div> : <div className="grid gap-4">{channelPosts.map((post) => <article key={post.id} className="overflow-hidden rounded-3xl border border-[#303a3c] bg-[#151c1d]">
          <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5"><ChannelAvatar channel={selectedChannel} size="h-10 w-10" /><div className="min-w-0 flex-1"><strong className="block truncate text-xs text-white">{selectedChannel.name}</strong><span className="mt-1 block text-[10px] text-[#9aa5a2]">{new Date(post.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}{post.updated_at !== post.created_at && <span className="ml-2 text-[#798680]">Edited</span>}</span></div>{selectedChannel.is_owner && <div className="flex gap-1"><button type="button" disabled={busy} onClick={() => { setEditingPostId(post.id); setPostDraft(post.body); setPostImages([]); }} className="rounded-lg px-2 py-1 text-xs font-semibold text-[#c7bdff] hover:bg-white/5">Edit</button><button type="button" disabled={busy} onClick={() => void deleteChannelPost(post.id)} className="rounded-lg px-2 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-400/10">Delete</button></div>}</div>
          {post.image_urls.length > 0 && <ChannelCarousel images={post.image_urls} channelName={selectedChannel.name} />}
          {post.body && <p className="whitespace-pre-wrap break-words px-4 py-4 text-sm leading-6 text-[#e1e8e5] sm:px-5">{post.body}</p>}
        </article>)}</div>}
      </div>}
    </div>

    {dialog && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
      <form onSubmit={(event) => void saveChannel(event)} role="dialog" aria-modal="true" aria-labelledby="channel-dialog-title" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[#3b4244] bg-[#171d1f] p-5 text-[#eef3f1] shadow-2xl sm:p-7">
        <header className="mb-5 flex items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#aaa0ff]">Chatterbox community</p><h2 id="channel-dialog-title" className="mt-1 text-xl font-bold">{dialog === "create" ? "Create a channel" : "Manage channel"}</h2></div><button type="button" aria-label="Close" onClick={() => setDialog(null)} className="rounded-lg px-3 py-1 text-xl text-[#aab4b1]">×</button></header>
        <div className="space-y-4">
          <label className="block text-sm font-semibold">Channel name<input value={channelName} onChange={(event) => setChannelName(event.target.value)} maxLength={80} minLength={2} required placeholder="e.g. Campus Football Club" className="mt-2 w-full rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /></label>
          <label className="block text-sm font-semibold">Channel description<textarea value={channelDescription} onChange={(event) => setChannelDescription(event.target.value)} maxLength={500} rows={3} placeholder="Tell people what this channel is about." className="mt-2 w-full resize-y rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /><span className="mt-1 block text-right text-[10px] font-normal text-[#85918e]">{channelDescription.length}/500</span></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold">Profile picture {dialog === "create" ? <span className="text-rose-300">*</span> : <span className="font-normal text-[#87938f]">(optional)</span>}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" required={dialog === "create"} onChange={(event) => setChannelAvatarFile(event.currentTarget.files?.[0] ?? null)} className="mt-2 block w-full text-[11px] text-[#b7c0bd] file:mr-2 file:rounded-lg file:border-0 file:bg-[#302d4c] file:px-3 file:py-2 file:text-[11px] file:font-semibold file:text-[#d2ccff]" />{channelAvatarFile && <span className="mt-2 block truncate text-[10px] font-normal text-[#9aa5a2]">Selected: {channelAvatarFile.name}</span>}</label>
            <label className="block text-sm font-semibold">Banner {dialog === "create" ? <span className="text-rose-300">*</span> : <span className="font-normal text-[#87938f]">(optional)</span>}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" required={dialog === "create"} onChange={(event) => setChannelBannerFile(event.currentTarget.files?.[0] ?? null)} className="mt-2 block w-full text-[11px] text-[#b7c0bd] file:mr-2 file:rounded-lg file:border-0 file:bg-[#302d4c] file:px-3 file:py-2 file:text-[11px] file:font-semibold file:text-[#d2ccff]" />{channelBannerFile && <span className="mt-2 block truncate text-[10px] font-normal text-[#9aa5a2]">Selected: {channelBannerFile.name}</span>}</label>
          </div>
          <p className="text-[10px] leading-4 text-[#899491]">JPG, PNG, WebP, or AVIF · up to 10 MB each{dialog === "edit" && " · Leave an image empty to keep the current one."}</p>
        </div>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-950/50 px-3 py-2 text-xs text-rose-200">{error}</p>}
        <footer className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setDialog(null)} className="rounded-xl px-4 py-2.5 text-xs font-semibold text-[#b4bfbc]">Cancel</button><button type="submit" disabled={busy || !channelName.trim()} className="rounded-xl bg-[#7164e8] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-45">{busy ? "Saving…" : dialog === "create" ? "Create channel" : "Save changes"}</button></footer>
      </form>
    </div>}
  </section>;
}
