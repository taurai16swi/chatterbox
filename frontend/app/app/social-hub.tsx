"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { CallHistoryRow, PostCommentRow, PostRow, ProfileDetails, ProfileRow } from "@/lib/supabase/database.types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { ProfileConnectionsDialog } from "./profile-connections-dialog";
import { ChatIcon } from "./chat-icon";

type ProfileView = ProfileRow & { avatar_url: string | null };
type Peer = { user_id: string; display_name: string; chatter_tag: string | null; avatar_url: string | null };
type PostItem = PostRow & {
  author: Peer | null;
  media_url: string | null;
  like_count: number | null;
  comment_count: number;
  view_count: number;
  liked_by_me: boolean;
  saved_by_me: boolean;
};
type PostComment = PostCommentRow & { author: Peer | null };
type CallItem = CallHistoryRow & { peer: Peer | null };
type HubView = "feed" | "profile" | "calls";
type PrivacySettings = {
  last_seen_visibility: "everyone" | "contacts" | "nobody";
  online_visibility: "everyone" | "contacts" | "nobody";
  profile_photo_visibility: "everyone" | "contacts" | "nobody";
  about_visibility: "everyone" | "contacts" | "nobody";
  read_receipts_enabled: boolean;
};

async function hubApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    ...init,
    headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
  const result = await response.json().catch(() => ({})) as { error?: string; message?: string };
  if (!response.ok) throw new Error(result.message ?? result.error ?? "We could not complete that action.");
  return result as T;
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "C";
}

function Avatar({ name, src, size = "h-11 w-11" }: { name: string; src?: string | null; size?: string }) {
  return <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#2C2844] font-semibold text-[#c7bdff] ${size}`} aria-hidden="true">
    {initials(name)}
    {/* eslint-disable-next-line @next/next/no-img-element -- User avatars use short lived Supabase URLs. */}
    {src && <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />}
  </span>;
}

function formatDuration(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return remainingSeconds ? `${minutes}m ${remainingSeconds}s` : `${minutes}m`;
}

export function SocialHub({
  view,
  currentUserId,
  profile,
  onEditProfile,
  onSignOut,
}: {
  view: HubView;
  currentUserId: string;
  profile: ProfileView;
  onEditProfile: () => void;
  onSignOut: () => void;
}) {
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [calls, setCalls] = useState<CallItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [postFilter, setPostFilter] = useState<"all" | "trending" | "reels">("all");
  const [profileTab, setProfileTab] = useState<"posts" | "reels" | "saved" | "archived">("posts");
  const [composeOpen, setComposeOpen] = useState(false);
  const [connectionList, setConnectionList] = useState<"followers" | "following" | null>(null);
  const [profileStats, setProfileStats] = useState<ProfileDetails | null>(null);
  const [ownPostCount, setOwnPostCount] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [privacySettings, setPrivacySettings] = useState<PrivacySettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [postKind, setPostKind] = useState<"post" | "reel" | "article">("post");
  const [caption, setCaption] = useState("");
  const [articleTitle, setArticleTitle] = useState("");
  const [articleBody, setArticleBody] = useState("");
  const [articleLinksDraft, setArticleLinksDraft] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [editingPost, setEditingPost] = useState<PostItem | null>(null);
  const [editCaption, setEditCaption] = useState("");
  const [editArticleTitle, setEditArticleTitle] = useState("");
  const [editArticleBody, setEditArticleBody] = useState("");
  const [editArticleLinks, setEditArticleLinks] = useState("");
  const [editMediaFile, setEditMediaFile] = useState<File | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");
  const [postComments, setPostComments] = useState<PostComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [shareMessage, setShareMessage] = useState("");
  const [audience, setAudience] = useState<"everyone" | "selected">("everyone");
  const [followers, setFollowers] = useState<Peer[]>([]);
  const [followersLoaded, setFollowersLoaded] = useState(false);
  const [recipientIds, setRecipientIds] = useState<string[]>([]);
  const [hideLikes, setHideLikes] = useState(false);
  const [composeBusy, setComposeBusy] = useState(false);
  const [composeError, setComposeError] = useState("");
  const [activityBusyId, setActivityBusyId] = useState("");
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const reelWatchRef = useRef(new Map<string, { seconds: number; lastTime: number | null; sent: boolean }>());
  const deepLinkedPostRef = useRef("");

  function trackReelPlayback(post: PostItem, video: HTMLVideoElement) {
    if (post.post_type !== "reel" || post.user_id === currentUserId) return;
    let progress = reelWatchRef.current.get(post.id);
    if (!progress) {
      progress = { seconds: 0, lastTime: null, sent: false };
      reelWatchRef.current.set(post.id, progress);
    }
    if (video.paused || document.hidden) {
      progress.lastTime = null;
      return;
    }
    if (progress.lastTime !== null) {
      const elapsed = video.currentTime - progress.lastTime;
      if (elapsed > 0 && elapsed <= 2.5) progress.seconds += elapsed;
    }
    progress.lastTime = video.currentTime;
    if (progress.seconds < 30 || progress.sent) return;
    progress.sent = true;
    void hubApi<{ counted: boolean }>(`/api/v1/posts/${post.id}/views`, { method: "POST", body: JSON.stringify({}) })
      .then(({ counted }) => {
        if (counted) setPosts((current) => current.map((item) => item.id === post.id ? { ...item, view_count: item.view_count + 1 } : item));
      })
      .catch(() => { progress!.sent = true; });
  }

  const visiblePosts = useMemo(() => {
    if (view === "feed") {
      const filtered = posts.filter((post) => postFilter !== "reels" || post.post_type === "reel");
      return postFilter === "trending"
        ? [...filtered].sort((left, right) => (right.like_count ?? 0) - (left.like_count ?? 0) || Date.parse(right.created_at) - Date.parse(left.created_at))
        : filtered;
    }
    if (profileTab === "saved" || profileTab === "archived") return posts;
    return posts.filter((post) => profileTab === "reels" ? post.post_type === "reel" : post.post_type === "post" || post.post_type === "article");
  }, [posts, postFilter, profileTab, view]);

  const loadPosts = useCallback(async () => {
    const saved = view === "profile" && profileTab === "saved";
    const archived = view === "profile" && profileTab === "archived";
    const sharedPostId = view === "feed" && typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("post") : null;
    const path = saved ? "/api/v1/posts?saved=true" : archived ? `/api/v1/posts?profileId=${currentUserId}&archived=true` : view === "profile" ? `/api/v1/posts?profileId=${currentUserId}` : sharedPostId ? `/api/v1/posts?post=${encodeURIComponent(sharedPostId)}` : "/api/v1/posts";
    const result = await hubApi<{ posts: PostItem[] }>(path);
    setPosts(result.posts);
    if (view === "profile" && !saved && !archived) setOwnPostCount(result.posts.length);
  }, [currentUserId, profileTab, view]);

  const loadCalls = useCallback(async () => {
    const result = await hubApi<{ calls: CallItem[] }>("/api/v1/call-history");
    setCalls(result.calls);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      setLoading(true);
      setError("");
      const tasks: Promise<void>[] = [];
      if (view === "feed" || view === "profile") tasks.push(loadPosts());
      if (view === "calls") tasks.push(loadCalls());
      if (view === "profile" && profile.chatter_tag) {
        tasks.push(hubApi<{ profile: ProfileDetails }>(`/api/v1/profiles/${currentUserId}?tag=${encodeURIComponent(profile.chatter_tag)}`)
          .then((result) => { if (active) setProfileStats(result.profile); }));
      }
      try {
        await Promise.all(tasks);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "We could not load this section.");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => { active = false; };
  }, [currentUserId, loadCalls, loadPosts, profile.chatter_tag, view]);

  useEffect(() => {
    if (!composeOpen || audience !== "selected") return;
    let active = true;
    void (async () => {
      await Promise.resolve();
      if (!active) return;
      setFollowersLoaded(false);
      setComposeError("");
      try {
        const results: Peer[] = [];
        let offset = 0;
        let hasMore = true;
        while (hasMore && results.length < 200) {
          const page = await hubApi<{ connections: Array<{ user_id: string; display_name: string; chatter_tag: string | null; avatar_url?: string | null }>; hasMore: boolean }>(
            `/api/v1/profiles/${currentUserId}/connections?type=followers&offset=${offset}`,
          );
          results.push(...page.connections.slice(0, 200 - results.length).map((person) => ({ ...person, avatar_url: person.avatar_url ?? null })));
          hasMore = page.hasMore;
          offset += page.connections.length;
        }
        if (active) { setFollowers(results); setFollowersLoaded(true); }
      } catch (loadError) {
        if (active) { setComposeError(loadError instanceof Error ? loadError.message : "We could not load followers."); setFollowersLoaded(true); }
      }
    })();
    return () => { active = false; };
  }, [audience, composeOpen, currentUserId]);

  useEffect(() => {
    if (view !== "calls") return;
    const timer = window.setInterval(() => { void loadCalls().catch(() => undefined); }, 15_000);
    return () => window.clearInterval(timer);
  }, [loadCalls, view]);

  useEffect(() => {
    if (view !== "feed" || posts.length === 0) return;
    const postId = new URLSearchParams(window.location.search).get("post");
    if (!postId || deepLinkedPostRef.current === postId) return;
    const target = posts.find((post) => post.id === postId);
    if (!target) return;
    const timer = window.setTimeout(() => {
      deepLinkedPostRef.current = postId;
      setSelectedPost(target);
      setPostComments([]);
      setCommentsLoading(true);
      void hubApi<{ comments: PostComment[] }>(`/api/v1/posts/${target.id}/comments`)
        .then((result) => setPostComments(result.comments))
        .catch((loadError) => setError(loadError instanceof Error ? loadError.message : "We could not load comments."))
        .finally(() => setCommentsLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [posts, view]);

  useEffect(() => {
    if (view !== "profile" || profileTab !== "saved") return;
    void Promise.resolve().then(() => loadPosts()).catch((loadError) => setError(loadError instanceof Error ? loadError.message : "We could not load saved posts."));
  }, [loadPosts, profileTab, view]);

  async function refresh() {
    setError("");
    try {
      if (view === "calls") await loadCalls();
      else await loadPosts();
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "We could not refresh this section.");
    }
  }

  async function openSettings() {
    setSettingsOpen(true);
    setSettingsLoading(true);
    setSettingsError("");
    try {
      const result = await hubApi<{ settings: PrivacySettings }>("/api/v1/settings/privacy");
      setPrivacySettings(result.settings);
    } catch (loadError) {
      setSettingsError(loadError instanceof Error ? loadError.message : "We could not load privacy settings.");
    } finally {
      setSettingsLoading(false);
    }
  }

  async function savePrivacySetting<K extends keyof PrivacySettings>(field: K, value: PrivacySettings[K]) {
    setSettingsSaving(true);
    setSettingsError("");
    try {
      const result = await hubApi<{ settings: PrivacySettings }>("/api/v1/settings/privacy", {
        method: "PATCH", body: JSON.stringify({ [field]: value }),
      });
      setPrivacySettings(result.settings);
    } catch (saveError) {
      setSettingsError(saveError instanceof Error ? saveError.message : "We could not save that setting.");
    } finally {
      setSettingsSaving(false);
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mediaFile) { setComposeError(postKind === "article" ? "Add a cover image for your article." : "Choose a photo or video first."); return; }
    if (mediaFile.size < 1 || mediaFile.size > 50 * 1024 * 1024) { setComposeError("Photos and videos must be 50 MB or smaller."); return; }
    if (postKind === "article" && !mediaFile.type.startsWith("image/")) { setComposeError("Articles need a cover image, not a video."); return; }
    if (postKind === "article") {
      if (!articleTitle.trim() || articleTitle.trim().length > 180) { setComposeError("Add an article title of up to 180 characters."); return; }
      if (!articleBody.trim() || articleBody.trim().length > 20_000) { setComposeError("Write an article of up to 20,000 characters."); return; }
      const articleLinks = articleLinksDraft.split(/\r?\n/).map((link) => link.trim()).filter(Boolean);
      if (articleLinks.length > 5) { setComposeError("Add up to five article links, one per line."); return; }
      if (articleLinks.some((link) => {
        try {
          const url = new URL(link);
          return link.length > 2048 || (url.protocol !== "https:" && url.protocol !== "http:") || Boolean(url.username || url.password);
        } catch {
          return true;
        }
      })) { setComposeError("Use full http or https links without sign-in details."); return; }
    } else {
      if (postKind === "reel" && !mediaFile.type.startsWith("video/")) { setComposeError("A reel needs a video file."); return; }
    }
    if (audience === "selected" && recipientIds.length === 0) { setComposeError("Choose at least one follower."); return; }
    setComposeBusy(true);
    setComposeError("");
    const id = crypto.randomUUID();
    const path = `${currentUserId}/${id}/media`;
    const supabase = createSupabaseBrowserClient();
    let uploaded = false;
    try {
      const { error: uploadError } = await supabase.storage.from("user-posts").upload(path, mediaFile, {
        cacheControl: "3600", contentType: mediaFile.type, upsert: false,
      });
      if (uploadError) throw new Error(uploadError.message || "We could not upload that file.");
      uploaded = true;
      await hubApi("/api/v1/posts", {
        method: "POST",
        body: JSON.stringify({
          id, postType: postKind, caption: caption.trim(),
          mediaPath: path, mediaMimeType: mediaFile.type, mediaSize: mediaFile.size,
          ...(postKind === "article" ? {
            articleTitle: articleTitle.trim(), articleBody: articleBody.trim(),
            articleLinks: articleLinksDraft.split(/\r?\n/).map((link) => link.trim()).filter(Boolean),
          } : {}),
          audience, hideLikeCount: hideLikes,
          recipientIds: audience === "selected" ? recipientIds : [],
        }),
      });
      setOwnPostCount((count) => count === null ? count : count + 1);
      setComposeOpen(false);
      setCaption("");
      setArticleTitle("");
      setArticleBody("");
      setArticleLinksDraft("");
      setMediaFile(null);
      setRecipientIds([]);
      setAudience("everyone");
      setHideLikes(false);
      await loadPosts();
    } catch (publishError) {
      if (uploaded) await supabase.storage.from("user-posts").remove([path]);
      setComposeError(publishError instanceof Error ? publishError.message : "We could not publish this post.");
    } finally {
      setComposeBusy(false);
    }
  }

  async function updatePostAction(post: PostItem, action: "like" | "save") {
    const key = `${post.id}:${action}`;
    setActivityBusyId(key);
    setError("");
    try {
      if (action === "like") {
        await hubApi(`/api/v1/posts/${post.id}/like`, { method: "POST", body: JSON.stringify({ liked: !post.liked_by_me }) });
        setPosts((current) => current.map((item) => item.id !== post.id ? item : {
          ...item,
          liked_by_me: !item.liked_by_me,
          like_count: item.like_count === null ? null : Math.max(0, item.like_count + (item.liked_by_me ? -1 : 1)),
        }));
      } else {
        await hubApi(`/api/v1/posts/${post.id}/save`, { method: "POST", body: JSON.stringify({ saved: !post.saved_by_me }) });
        setPosts((current) => current.filter((item) => !(view === "profile" && profileTab === "saved" && item.id === post.id))
          .map((item) => item.id === post.id ? { ...item, saved_by_me: !item.saved_by_me } : item));
      }
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "We could not update that post.");
    } finally {
      setActivityBusyId("");
    }
  }

  async function toggleLikeVisibility(post: PostItem) {
    setActivityBusyId(post.id);
    try {
      await hubApi(`/api/v1/posts/${post.id}`, { method: "PATCH", body: JSON.stringify({ hideLikeCount: !post.hide_like_count }) });
      setPosts((current) => current.map((item) => item.id === post.id ? { ...item, hide_like_count: !item.hide_like_count } : item));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "We could not update likes visibility.");
    } finally {
      setActivityBusyId("");
    }
  }

  function openPostEditor(post: PostItem) {
    setEditingPost(post);
    setEditCaption(post.caption);
    setEditArticleTitle(post.article_title ?? "");
    setEditArticleBody(post.article_body ?? "");
    setEditArticleLinks(post.article_links.join("\n"));
    setEditMediaFile(null);
    setEditError("");
  }

  async function savePostEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingPost || editBusy) return;
    if (editCaption.trim().length > 2200) { setEditError("Captions can be up to 2,200 characters."); return; }
    const links = editArticleLinks.split(/\r?\n/).map((link) => link.trim()).filter(Boolean);
    if (editingPost.post_type === "article") {
      if (!editArticleTitle.trim() || editArticleTitle.trim().length > 180) { setEditError("Add an article title of up to 180 characters."); return; }
      if (!editArticleBody.trim() || editArticleBody.trim().length > 20_000) { setEditError("Write an article of up to 20,000 characters."); return; }
      if (links.length > 5 || links.some((link) => {
        try { const url = new URL(link); return link.length > 2048 || (url.protocol !== "https:" && url.protocol !== "http:") || Boolean(url.username || url.password); }
        catch { return true; }
      })) { setEditError("Use up to five full http or https links without sign-in details."); return; }
    }
    if (editMediaFile) {
      const validType = editingPost.post_type === "article"
        ? editMediaFile.type.startsWith("image/")
        : editingPost.post_type === "reel" ? editMediaFile.type.startsWith("video/")
          : editMediaFile.type.startsWith("image/") || editMediaFile.type.startsWith("video/");
      if (!validType || editMediaFile.size < 1 || editMediaFile.size > 50 * 1024 * 1024) {
        setEditError(editingPost.post_type === "article" ? "Choose an image up to 50 MB for this article cover." : "Choose the right image or video type, up to 50 MB.");
        return;
      }
    }
    setEditBusy(true);
    setEditError("");
    const supabase = createSupabaseBrowserClient();
    let uploadedPath = "";
    try {
      const update: Record<string, unknown> = {
        caption: editCaption.trim(),
        ...(editingPost.post_type === "article" ? {
          articleTitle: editArticleTitle.trim(),
          articleBody: editArticleBody.trim(),
          articleLinks: links,
        } : {}),
      };
      if (editMediaFile) {
        uploadedPath = `${currentUserId}/${editingPost.id}/media-${crypto.randomUUID()}`;
        const { error: uploadError } = await supabase.storage.from("user-posts").upload(uploadedPath, editMediaFile, {
          cacheControl: "3600", contentType: editMediaFile.type, upsert: false,
        });
        if (uploadError) throw new Error("We could not upload the replacement media.");
        update.mediaPath = uploadedPath;
        update.mediaMimeType = editMediaFile.type;
        update.mediaSize = editMediaFile.size;
      }
      await hubApi(`/api/v1/posts/${editingPost.id}`, { method: "PATCH", body: JSON.stringify(update) });
      setEditingPost(null);
      setEditMediaFile(null);
      await loadPosts();
    } catch (saveError) {
      if (uploadedPath) await supabase.storage.from("user-posts").remove([uploadedPath]);
      setEditError(saveError instanceof Error ? saveError.message : "We could not edit this post.");
    } finally {
      setEditBusy(false);
    }
  }

  async function setPostArchived(post: PostItem, archived: boolean) {
    setActivityBusyId(post.id);
    setError("");
    try {
      await hubApi(`/api/v1/posts/${post.id}`, { method: "PATCH", body: JSON.stringify({ archived }) });
      await loadPosts();
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : "We could not update this post.");
    } finally {
      setActivityBusyId("");
    }
  }

  async function deletePost(post: PostItem) {
    if (!window.confirm("Delete this post permanently?")) return;
    setActivityBusyId(post.id);
    try {
      await hubApi(`/api/v1/posts/${post.id}`, { method: "DELETE" });
      setPosts((current) => current.filter((item) => item.id !== post.id));
      if (post.user_id === currentUserId) setOwnPostCount((count) => count === null ? count : Math.max(0, count - 1));
      setSelectedPost(null);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "We could not delete this post.");
    } finally {
      setActivityBusyId("");
    }
  }

  async function downloadPost(post: PostItem) {
    try {
      const { url } = await hubApi<{ url: string }>(`/api/v1/posts/${post.id}/download`);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.rel = "noreferrer";
      anchor.download = `${post.post_type}-${post.id}`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "We could not download this post.");
    }
  }

  async function openPost(post: PostItem) {
    setSelectedPost(post);
    setCommentDraft("");
    setPostComments([]);
    setCommentsLoading(true);
    try {
      const result = await hubApi<{ comments: PostComment[] }>(`/api/v1/posts/${post.id}/comments`);
      setPostComments(result.comments);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "We could not load comments.");
    } finally {
      setCommentsLoading(false);
    }
  }

  async function publishComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedPost || !commentDraft.trim() || commentBusy) return;
    setCommentBusy(true);
    try {
      await hubApi(`/api/v1/posts/${selectedPost.id}/comments`, { method: "POST", body: JSON.stringify({ body: commentDraft.trim() }) });
      const result = await hubApi<{ comments: PostComment[] }>(`/api/v1/posts/${selectedPost.id}/comments`);
      setPostComments(result.comments);
      setCommentDraft("");
      setPosts((current) => current.map((post) => post.id === selectedPost.id ? { ...post, comment_count: result.comments.length } : post));
    } catch (commentError) {
      setError(commentError instanceof Error ? commentError.message : "We could not add your comment.");
    } finally {
      setCommentBusy(false);
    }
  }

  async function deleteComment(comment: PostComment) {
    if (!selectedPost) return;
    try {
      await hubApi(`/api/v1/posts/${selectedPost.id}/comments/${comment.id}`, { method: "DELETE" });
      setPostComments((current) => current.filter((item) => item.id !== comment.id));
      setPosts((current) => current.map((post) => post.id === selectedPost.id ? { ...post, comment_count: Math.max(0, post.comment_count - 1) } : post));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "We could not delete that comment.");
    }
  }

  async function sharePost(post: PostItem) {
    const url = new URL("/app", window.location.origin);
    url.searchParams.set("post", post.id);
    const title = post.post_type === "article" ? post.article_title || "Chatterbox article" : `${post.author?.display_name ?? profile.display_name}'s Chatterbox post`;
    const shareData = { title, text: post.caption || "See this post on Chatterbox", url: url.toString() };
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(url.toString());
        setShareMessage("Post link copied to clipboard.");
      }
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(url.toString());
        setShareMessage("Post link copied to clipboard.");
      } catch {
        window.prompt("Copy this Chatterbox link", url.toString());
      }
    }
  }

  function renderPost(post: PostItem, expanded = false) {
    const own = post.user_id === currentUserId;
    const authorName = post.author?.display_name ?? (own ? profile.display_name : "Chatterbox member");
    const isArticle = post.post_type === "article";
    const isVideo = Boolean(post.media_mime_type?.startsWith("video/"));
    return <article key={post.id} className="overflow-hidden rounded-3xl border border-[#2B3436] bg-[#151B1D] shadow-lg">
      <header className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <Avatar name={authorName} src={post.author?.avatar_url ?? (own ? profile.avatar_url : null)} size="h-10 w-10" />
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-[#edf3f1]">{authorName}</p><p className="text-xs text-[#98a4a1]">{post.author?.chatter_tag ? `@${post.author.chatter_tag} · ` : ""}{isArticle ? "Article" : post.post_type === "reel" ? `Reel · ${post.view_count.toLocaleString()} views` : "Post"} · {new Date(post.created_at).toLocaleDateString()}</p></div>
        {own && <div className="flex flex-wrap justify-end gap-1">
          <button type="button" disabled={activityBusyId === post.id} onClick={() => void toggleLikeVisibility(post)} className="rounded-lg px-2 py-1 text-[11px] text-[#c6cbd0] hover:bg-white/5">{post.hide_like_count ? "Show likes" : "Hide likes"}</button>
          <button type="button" disabled={activityBusyId === post.id} onClick={() => openPostEditor(post)} className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[#c7bdff] hover:bg-white/5">Edit</button>
        </div>}
      </header>
      {isArticle ? <div className="border-y border-[#2B3436] bg-gradient-to-br from-[#23203d] to-[#151b1d]">
        {post.media_url ? (
          /* eslint-disable-next-line @next/next/no-img-element -- Article covers use private, signed Supabase URLs. */
          <img src={post.media_url} alt={post.article_title || "Article cover"} className="max-h-[420px] w-full object-cover" />
        ) : <div className="grid h-36 place-items-center bg-[#201d35] text-xs font-semibold uppercase tracking-[.18em] text-[#aaa0ff]">Campus article</div>}
        <div className="px-6 py-7 sm:px-9">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#aaa0ff]">Campus article</p>
          <h2 className="mt-3 text-2xl font-bold leading-tight text-white">{post.article_title}</h2>
          <p className={`mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-[#d3dbd8] ${expanded ? "" : "max-h-56 overflow-hidden"}`}>{post.article_body}</p>
          {post.article_links.length > 0 && <div className="mt-5 flex flex-wrap gap-2">{post.article_links.map((link, index) => <a key={`${link}-${index}`} href={link} target="_blank" rel="noopener noreferrer" className="rounded-full border border-[#5a527a] px-3 py-1.5 text-xs font-semibold text-[#d1caff] hover:bg-white/5">Read related link ↗</a>)}</div>}
        </div>
      </div> : <div className={`${expanded ? "max-h-[72vh]" : "max-h-[640px]"} flex min-h-44 items-center justify-center overflow-hidden bg-black`}>
        {post.media_url && isVideo
          ? <video src={post.media_url} controls playsInline preload="metadata" onPlay={(event) => { let progress = reelWatchRef.current.get(post.id); if (!progress) { progress = { seconds: 0, lastTime: null, sent: false }; reelWatchRef.current.set(post.id, progress); } progress.lastTime = event.currentTarget.currentTime; }} onPause={() => { const progress = reelWatchRef.current.get(post.id); if (progress) progress.lastTime = null; }} onSeeking={(event) => { const progress = reelWatchRef.current.get(post.id); if (progress) progress.lastTime = event.currentTarget.currentTime; }} onTimeUpdate={(event) => trackReelPlayback(post, event.currentTarget)} className="max-h-[72vh] max-w-full object-contain" />
          : post.media_url ? (
            /* eslint-disable-next-line @next/next/no-img-element -- Post media uses private, signed Supabase URLs. */
            <img src={post.media_url} alt={post.caption || "Chatterbox post"} className="max-h-[72vh] w-full object-contain" />
          )
            : <p className="p-8 text-sm text-white/70">Media is unavailable.</p>}
      </div>}
      <div className="px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={post.liked_by_me} disabled={activityBusyId === `${post.id}:like`} onClick={() => void updatePostAction(post, "like")} className={`rounded-lg px-2.5 py-1.5 text-sm font-semibold ${post.liked_by_me ? "text-rose-400" : "text-[#d5dcda] hover:bg-white/5"}`}>{post.liked_by_me ? "♥ Liked" : "♡ Like"}</button>
          <span className="text-xs text-[#9ea9a6]">{post.like_count === null ? "Likes hidden" : `${post.like_count} ${post.like_count === 1 ? "like" : "likes"}`}</span>
          <span className="flex-1" />
          <button type="button" aria-pressed={post.saved_by_me} disabled={activityBusyId === `${post.id}:save`} onClick={() => void updatePostAction(post, "save")} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#c7bdff] hover:bg-white/5">{post.saved_by_me ? "Saved" : "Save"}</button>
          {post.media_path && <button type="button" onClick={() => void downloadPost(post)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#c7bdff] hover:bg-white/5">Download</button>}
          <button type="button" onClick={() => void sharePost(post)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#c7bdff] hover:bg-white/5">Share</button>
          {own && <button type="button" disabled={activityBusyId === post.id} onClick={() => void setPostArchived(post, !post.archived_at)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#c7bdff] hover:bg-white/5">{post.archived_at ? "Restore" : "Archive"}</button>}
          {own && <button type="button" disabled={activityBusyId === post.id} onClick={() => void deletePost(post)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-400/10">Delete</button>}
        </div>
        <button type="button" onClick={() => void openPost(post)} className="mt-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-[#bdb4ff] hover:bg-white/5">Comment · {post.comment_count}</button>
        {post.caption && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-[#e5e9e7]"><strong className="mr-2">{authorName}</strong>{post.caption}</p>}
        {own && <p className="mt-2 text-[10px] text-[#879390]">Audience: {post.audience === "everyone" ? "Everyone on Chatterbox" : "Selected followers"}</p>}
      </div>
      {expanded && <section className="border-t border-[#2B3436] px-4 py-4 sm:px-5" aria-label="Comments">
        <h3 className="text-sm font-bold text-white">Comments <span className="font-normal text-[#93a09d]">{postComments.length}</span></h3>
        {commentsLoading && <p className="py-4 text-xs text-[#98a4a1]">Loading comments…</p>}
        {!commentsLoading && <div className="mt-3 max-h-64 space-y-3 overflow-y-auto">
          {postComments.map((comment) => <div key={comment.id} className="flex items-start gap-2.5">
            <Avatar name={comment.author?.display_name ?? "Chatterbox member"} src={comment.author?.avatar_url} size="h-8 w-8" />
            <div className="min-w-0 flex-1 rounded-xl bg-[#202729] px-3 py-2"><p className="text-[11px] font-semibold text-white">{comment.author?.display_name ?? "Chatterbox member"}</p><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-[#d7dfdc]">{comment.body}</p></div>
            {comment.user_id === currentUserId && <button type="button" onClick={() => void deleteComment(comment)} className="px-1 py-2 text-[10px] text-rose-300">Delete</button>}
          </div>)}
          {!postComments.length && <p className="py-3 text-xs text-[#98a4a1]">No comments yet. Start the conversation.</p>}
        </div>}
        <form onSubmit={(event) => void publishComment(event)} className="mt-3 flex items-end gap-2"><textarea value={commentDraft} onChange={(event) => setCommentDraft(event.target.value)} maxLength={2000} rows={2} placeholder="Write a comment…" className="min-h-11 flex-1 resize-y rounded-xl border border-[#374042] bg-[#101617] px-3 py-2 text-xs outline-none focus:border-[#9b91ff]" /><button type="submit" disabled={commentBusy || !commentDraft.trim()} className="rounded-xl bg-[#7164e8] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-45">{commentBusy ? "Posting…" : "Post"}</button></form>
      </section>}
    </article>;
  }

  const emptyMessage = view === "profile"
    ? profileTab === "saved" ? "Posts you save will be collected here." : profileTab === "archived" ? "Archived posts are visible only to you. Restore one to put it back on your profile." : profileTab === "reels" ? "Your reels will appear here." : "Share your first campus moment."
    : postFilter === "reels" ? "Reels from people in your Chatterbox community will appear here." : "Be the first to share a campus moment.";

  return <section className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#101617]" aria-label={view === "calls" ? "Call history" : view === "profile" ? "Your profile" : "Feed"}>
    <header className="flex flex-wrap items-center gap-3 border-b border-[#283133] px-5 py-4 sm:px-8">
      <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#9c91ff]">Chatterbox campus</p><h1 className="mt-1 text-xl font-bold text-[#eff4f2]">{view === "calls" ? "Call history" : view === "profile" ? profileTab === "archived" ? "Archived posts" : "Your profile" : "Campus feed"}</h1></div>
      {view === "feed" && <>
          <div className="flex rounded-xl bg-[#1b2224] p-1" role="group" aria-label="Filter feed">
            {(["all", "trending", "reels"] as const).map((filter) => <button key={filter} type="button" onClick={() => setPostFilter(filter)} aria-pressed={postFilter === filter} className={`rounded-lg px-2.5 py-2 text-xs font-semibold ${postFilter === filter ? "bg-[#39346b] text-white" : "text-[#9aa5a2]"}`}>{filter === "all" ? "For you" : filter === "trending" ? "Trending" : "Reels"}</button>)}
          </div>
          <button type="button" onClick={() => { setComposeError(""); setComposeOpen(true); }} className="rounded-xl bg-[#7164e8] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#5b4ed0]">＋ Create</button>
      </>}
      {view === "profile" && <div className="relative">
        <button type="button" onClick={() => setProfileMenuOpen((open) => !open)} aria-label="Profile menu" aria-expanded={profileMenuOpen} className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#3a4143] text-[#dce5e2] hover:bg-white/5"><ChatIcon name="menu" size={21} /></button>
        {profileMenuOpen && <div className="absolute right-0 top-12 z-30 w-52 overflow-hidden rounded-2xl border border-[#3a4542] bg-[#1b2421] p-1.5 shadow-2xl">
          <button type="button" onClick={() => { setProfileMenuOpen(false); void openSettings(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#e7edeb] hover:bg-white/5"><ChatIcon name="settings" size={17} className="text-[#9BE3C1]" />Settings</button>
          <button type="button" onClick={() => { setProfileMenuOpen(false); onEditProfile(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#e7edeb] hover:bg-white/5"><ChatIcon name="edit" size={17} className="text-[#F3C778]" />Edit profile</button>
          <button type="button" onClick={() => { setProfileMenuOpen(false); setProfileTab("archived"); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#e7edeb] hover:bg-white/5"><ChatIcon name="archive" size={17} className="text-[#9BE3C1]" />Archived posts</button>
          <button type="button" onClick={() => { setProfileMenuOpen(false); onSignOut(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#F0958E] hover:bg-white/5"><ChatIcon name="logout" size={17} />Sign out</button>
        </div>}
      </div>}
      {view === "calls" && <button type="button" onClick={() => void refresh()} className="rounded-xl border border-[#3a4143] px-3 py-2 text-xs font-semibold text-[#e7edeb] hover:bg-white/5">Refresh</button>}
    </header>

    {error && <p role="alert" className="mx-5 mt-4 rounded-xl border border-rose-900/50 bg-rose-950/30 px-4 py-3 text-sm text-rose-200 sm:mx-8">{error}</p>}
    {shareMessage && <p role="status" className="mx-5 mt-3 rounded-xl border border-emerald-800/60 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200 sm:mx-8">{shareMessage}<button type="button" onClick={() => setShareMessage("")} className="ml-3 font-semibold">Dismiss</button></p>}

    {view === "profile" && <>
      <div className="border-b border-[#283133] px-5 py-6 sm:px-10 sm:py-9">
        <div className="mx-auto flex max-w-4xl items-center gap-5 sm:gap-12">
          <Avatar name={profile.display_name} src={profile.avatar_url} size="h-20 w-20 sm:h-32 sm:w-32" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-bold text-white sm:text-2xl">{profile.display_name}</h2><span className="text-sm text-[#a7a2c3]">@{profile.chatter_tag}</span></div>
            <div className="mt-4 flex gap-5 text-sm text-[#e2e8e6] sm:gap-9">
              <span><strong>{profileStats?.follower_count ?? "…"}</strong> followers</span>
              <span><strong>{profileStats?.following_count ?? "…"}</strong> following</span>
              <span><strong>{ownPostCount ?? posts.filter((post) => post.user_id === currentUserId).length}</strong> posts</span>
            </div>
            {profile.about && <p className="mt-4 max-w-xl whitespace-pre-wrap text-sm leading-6 text-[#c3ccca]">{profile.about}</p>}
            {!!profile.links?.length && <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">{profile.links.map((link) => <a key={link} href={link} target="_blank" rel="noreferrer" className="max-w-full truncate text-xs font-semibold text-[#b6adff] underline-offset-4 hover:underline">↗ {new URL(link).hostname}</a>)}</div>}
          </div>
        </div>
        <div className="mx-auto mt-5 flex max-w-4xl gap-2">
          <button type="button" onClick={() => setConnectionList("followers")} className="rounded-lg border border-[#343d3f] px-3 py-2 text-xs font-semibold text-[#dfe5e3]">View followers</button>
          <button type="button" onClick={() => setConnectionList("following")} className="rounded-lg border border-[#343d3f] px-3 py-2 text-xs font-semibold text-[#dfe5e3]">View following</button>
          <button type="button" onClick={() => { setComposeError(""); setComposeOpen(true); }} className="rounded-lg bg-[#7164e8] px-3 py-2 text-xs font-semibold text-white">＋ Create post or reel</button>
        </div>
      </div>
      <div className="flex justify-center gap-7 border-b border-[#283133] px-4">
        {(["posts", "reels", "saved"] as const).map((tab) => <button key={tab} type="button" onClick={() => setProfileTab(tab)} aria-pressed={profileTab === tab} className={`border-b-2 px-2 py-3 text-[11px] font-bold uppercase tracking-[0.14em] ${profileTab === tab ? "border-[#a99fff] text-white" : "border-transparent text-[#88928f]"}`}>{tab}</button>)}
      </div>
    </>}

    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-7">
      {loading && <p className="py-12 text-center text-sm text-[#9ca7a4]">Loading…</p>}
      {!loading && view !== "calls" && visiblePosts.length === 0 && <div className="mx-auto max-w-sm py-16 text-center"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#24213b] text-2xl text-[#b9afff]">{view === "profile" && profileTab === "saved" ? "▣" : "＋"}</div><h2 className="mt-4 text-lg font-bold text-white">{view === "profile" && profileTab === "saved" ? "Nothing saved yet" : view === "profile" ? profileTab === "archived" ? "No archived posts" : "Start your profile" : "Nothing in your feed yet"}</h2><p className="mt-2 text-sm leading-6 text-[#9aa5a2]">{emptyMessage}</p>{view === "profile" && profileTab !== "saved" && profileTab !== "archived" && <button type="button" onClick={() => setComposeOpen(true)} className="mt-5 rounded-xl bg-[#7164e8] px-4 py-2.5 text-xs font-bold text-white">Create a post</button>}</div>}
      {!loading && view === "feed" && visiblePosts.length > 0 && <div className="mx-auto grid max-w-2xl gap-5">{visiblePosts.map((post) => renderPost(post))}</div>}
      {!loading && view === "profile" && visiblePosts.length > 0 && <div className="mx-auto grid max-w-4xl grid-cols-3 gap-1.5 sm:gap-3">{visiblePosts.map((post) => <button key={post.id} type="button" onClick={() => void openPost(post)} aria-label={`Open ${post.post_type} by ${profile.display_name}`} className="group relative aspect-square overflow-hidden rounded-lg bg-black">
        {post.post_type === "article" ? <span className="relative flex h-full flex-col justify-end overflow-hidden bg-gradient-to-br from-[#302d4c] to-[#171d1f] text-left">
          {post.media_url && <>
            {/* eslint-disable-next-line @next/next/no-img-element -- Article covers use private, signed Supabase URLs. */}
            <img src={post.media_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-55" />
          </>}
          <span className="relative bg-gradient-to-t from-black/90 via-black/55 to-transparent p-3 pt-10"><span className="text-[8px] font-bold uppercase tracking-widest text-[#c8bfff]">Article</span><strong className="mt-2 line-clamp-4 block text-[10px] leading-4 text-white sm:text-sm">{post.article_title}</strong></span>
        </span> : post.media_url && post.media_mime_type?.startsWith("video/") ? <video src={post.media_url} muted playsInline preload="metadata" className="h-full w-full object-cover" /> : post.media_url ? (
          /* eslint-disable-next-line @next/next/no-img-element -- Post previews use private, signed Supabase URLs. */
          <img src={post.media_url} alt={post.caption || "Post preview"} className="h-full w-full object-cover" />
        ) : <span className="flex h-full items-center justify-center text-xs text-white">Unavailable</span>}
        <span className="absolute inset-0 flex items-center justify-center gap-2 bg-black/55 text-sm font-semibold text-white opacity-0 transition group-hover:opacity-100">♥ {post.like_count ?? "—"}</span>
        {post.post_type === "reel" && <span className="absolute right-2 top-2 rounded-md bg-black/50 px-2 py-1 text-[9px] font-bold uppercase text-white">Reel</span>}
      </button>)}</div>}
      {!loading && view === "calls" && calls.length === 0 && <div className="py-16 text-center"><h2 className="text-lg font-bold text-white">No calls yet</h2><p className="mt-2 text-sm text-[#98a4a1]">Your incoming and outgoing audio and video calls will show up here.</p></div>}
      {!loading && view === "calls" && calls.length > 0 && <div className="mx-auto max-w-3xl divide-y divide-[#283133] rounded-2xl border border-[#283133] bg-[#151B1D] px-4 sm:px-6">{calls.map((call) => {
        const peerName = call.peer?.display_name ?? "Chatterbox contact";
        const statusLabel = call.status === "missed" ? "Missed" : call.status === "declined" ? "Declined" : "Completed";
        return <article key={call.id} className="flex items-center gap-3 py-4 sm:gap-4"><Avatar name={peerName} src={call.peer?.avatar_url} size="h-11 w-11" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-[#eef3f1]">{peerName}</p><p className="mt-1 text-xs text-[#9ba6a3]">{call.direction === "incoming" ? "Incoming" : "Outgoing"} {call.media_kind} call · {statusLabel}</p></div><div className="text-right"><time className="block text-xs text-[#cbd3d1]">{new Date(call.started_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time><span className="mt-1 block text-[10px] text-[#899491]">{call.status === "ended" ? formatDuration(call.duration_seconds) : "—"}</span></div></article>;
      })}</div>}
    </div>

    {composeOpen && <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/65 p-4" role="presentation">
      <form onSubmit={(event) => void publish(event)} role="dialog" aria-modal="true" aria-labelledby="create-post-title" className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[#3b4244] bg-[#171d1f] text-[#eef3f1] shadow-2xl">
        <header className="flex items-center justify-between border-b border-[#2d3537] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#aaa0ff]">Share a campus moment</p><h2 id="create-post-title" className="mt-1 text-xl font-bold">Create post or reel</h2></div><button type="button" onClick={() => setComposeOpen(false)} aria-label="Close" className="rounded-lg px-3 py-2 text-lg text-[#aab4b1] hover:bg-white/5">×</button></header>
        <div className="space-y-4 overflow-y-auto px-5 py-5">
          <div className="flex flex-wrap gap-2">{(["post", "reel", "article"] as const).map((kind) => <button key={kind} type="button" onClick={() => { setPostKind(kind); setMediaFile(null); if (mediaInputRef.current) mediaInputRef.current.value = ""; }} aria-pressed={postKind === kind} className={`rounded-xl px-4 py-2 text-xs font-bold capitalize ${postKind === kind ? "bg-[#5a4fc3] text-white" : "bg-[#252d2f] text-[#aeb7b5]"}`}>{kind}</button>)}</div>
          <input ref={mediaInputRef} type="file" accept={postKind === "reel" ? "video/mp4,video/webm" : postKind === "article" ? "image/jpeg,image/png,image/webp,image/avif" : "image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm"} className="sr-only" onChange={(event) => setMediaFile(event.target.files?.[0] ?? null)} />
          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-[#42494b] p-4"><span className="text-2xl">{mediaFile?.type.startsWith("video/") ? "▶" : "▧"}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{mediaFile?.name ?? (postKind === "reel" ? "Choose a video for your reel" : postKind === "article" ? "Choose an article cover image" : "Choose a photo or video")}</p><p className="mt-1 text-xs text-[#929d9a]">{postKind === "reel" ? "MP4 or WebM · up to 50 MB" : postKind === "article" ? "JPG, PNG, WebP or AVIF · up to 50 MB" : "JPG, PNG, WebP, AVIF, MP4 or WebM · up to 50 MB"}</p></div><button type="button" onClick={() => mediaInputRef.current?.click()} className="rounded-lg bg-[#302d4c] px-3 py-2 text-xs font-bold text-[#d2ccff]">Choose file</button></div>
          {postKind === "article" && <>
            <label className="block text-sm font-semibold">Headline<input value={articleTitle} onChange={(event) => setArticleTitle(event.target.value)} maxLength={180} placeholder="Write a clear article headline" className="mt-2 w-full rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /></label>
            <label className="block text-sm font-semibold">Related links <span className="font-normal text-[#899491]">(optional, up to 5)</span><textarea value={articleLinksDraft} onChange={(event) => setArticleLinksDraft(event.target.value)} rows={3} placeholder="https://example.com/source\nOne link per line" className="mt-2 w-full resize-y rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /><span className="mt-1 block text-xs font-normal text-[#899491]">Use full http or https links, one per line.</span></label>
            <label className="block text-sm font-semibold">Article body<textarea value={articleBody} onChange={(event) => setArticleBody(event.target.value)} maxLength={20_000} rows={8} placeholder="Write your article or campus update…" className="mt-2 w-full resize-y rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /></label>
          </>}
          <label className="block text-sm font-semibold">{postKind === "article" ? "Short summary (optional)" : "Caption"}<textarea value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={2200} rows={3} placeholder={postKind === "article" ? "A short intro for the feed" : "What's happening on campus?"} className="mt-2 w-full resize-y rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /></label>
          <label className="block text-sm font-semibold">Who can see this?
            <select value={audience} onChange={(event) => { setAudience(event.target.value as "everyone" | "selected"); setRecipientIds([]); setComposeError(""); }} className="mt-2 w-full rounded-xl border border-[#374042] bg-[#101617] px-3 py-3 text-sm font-normal">
              <option value="everyone">Everyone on Chatterbox</option><option value="selected">Selected followers</option>
            </select>
          </label>
          {audience === "selected" && <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[#374042] p-2">
            {followers.length === 0 ? <p className="p-2 text-xs text-[#98a4a1]">{composeError ? "Could not load followers." : followersLoaded ? "You do not have followers yet." : "Loading your followers…"}</p> : followers.map((follower) => <label key={follower.user_id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5"><input type="checkbox" checked={recipientIds.includes(follower.user_id)} disabled={!recipientIds.includes(follower.user_id) && recipientIds.length >= 200} onChange={(event) => setRecipientIds((current) => event.target.checked ? [...current, follower.user_id] : current.filter((id) => id !== follower.user_id))} className="accent-[#9185ff]" /><Avatar name={follower.display_name} src={follower.avatar_url} size="h-8 w-8" /><span className="min-w-0 flex-1 truncate text-xs">{follower.display_name}</span><span className="truncate text-[10px] text-[#8f9a97]">@{follower.chatter_tag}</span></label>)}
          </div>}
          <label className="flex items-start gap-3 rounded-xl border border-[#343c3e] px-3 py-3 text-xs"><input type="checkbox" checked={hideLikes} onChange={(event) => setHideLikes(event.target.checked)} className="mt-0.5 accent-[#9185ff]" /><span><strong className="block">Hide like count</strong><span className="mt-1 block text-[#96a19e]">You can change this setting after you publish.</span></span></label>
          {composeError && <p role="alert" className="rounded-xl bg-rose-950/50 px-3 py-2 text-xs text-rose-200">{composeError}</p>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-[#2d3537] px-5 py-4"><button type="button" onClick={() => setComposeOpen(false)} className="rounded-xl px-4 py-2.5 text-xs font-semibold text-[#b4bfbc]">Cancel</button><button type="submit" disabled={composeBusy || !mediaFile || (postKind === "article" && (!articleTitle.trim() || !articleBody.trim())) || (audience === "selected" && recipientIds.length === 0)} className="rounded-xl bg-[#7164e8] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-45">{composeBusy ? "Publishing…" : "Publish"}</button></footer>
      </form>
    </div>}

    {editingPost && <div className="fixed inset-0 z-[68] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !editBusy) setEditingPost(null); }}>
      <form onSubmit={(event) => void savePostEdits(event)} role="dialog" aria-modal="true" aria-labelledby="edit-post-title" className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[#3b4244] bg-[#171d1f] text-[#eef3f1] shadow-2xl">
        <header className="flex items-center justify-between border-b border-[#2d3537] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#aaa0ff]">Update your content</p><h2 id="edit-post-title" className="mt-1 text-xl font-bold">Edit {editingPost.post_type}</h2></div><button type="button" disabled={editBusy} onClick={() => setEditingPost(null)} aria-label="Close" className="rounded-lg px-3 py-2 text-lg text-[#aab4b1] hover:bg-white/5">×</button></header>
        <div className="space-y-4 overflow-y-auto px-5 py-5">
          {editingPost.post_type === "article" && <>
            <label className="block text-sm font-semibold">Headline<input value={editArticleTitle} onChange={(event) => setEditArticleTitle(event.target.value)} maxLength={180} required className="mt-2 w-full rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /></label>
            <label className="block text-sm font-semibold">Article body<textarea value={editArticleBody} onChange={(event) => setEditArticleBody(event.target.value)} maxLength={20_000} rows={8} required className="mt-2 w-full resize-y rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /></label>
            <label className="block text-sm font-semibold">Related links <span className="font-normal text-[#899491]">(one per line, up to 5)</span><textarea value={editArticleLinks} onChange={(event) => setEditArticleLinks(event.target.value)} rows={3} className="mt-2 w-full resize-y rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /></label>
          </>}
          <label className="block text-sm font-semibold">{editingPost.post_type === "article" ? "Short summary" : "Caption"}<textarea value={editCaption} onChange={(event) => setEditCaption(event.target.value)} maxLength={2200} rows={3} className="mt-2 w-full resize-y rounded-xl border border-[#374042] bg-[#101617] px-4 py-3 text-sm font-normal outline-none focus:border-[#9b91ff]" /></label>
          <label className="block text-sm font-semibold">Replace media <span className="font-normal text-[#899491]">(optional)</span><input type="file" accept={editingPost.post_type === "reel" ? "video/mp4,video/webm" : editingPost.post_type === "article" ? "image/*" : "image/*,video/mp4,video/webm"} onChange={(event) => setEditMediaFile(event.target.files?.[0] ?? null)} className="mt-2 block w-full text-xs text-[#b7c0bd] file:mr-3 file:rounded-lg file:border-0 file:bg-[#302d4c] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#d2ccff]" />{editMediaFile && <span className="mt-1 block text-xs text-[#96a19e]">{editMediaFile.name}</span>}</label>
          {editError && <p role="alert" className="rounded-xl bg-rose-950/50 px-3 py-2 text-xs text-rose-200">{editError}</p>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-[#2d3537] px-5 py-4"><button type="button" disabled={editBusy} onClick={() => setEditingPost(null)} className="rounded-xl px-4 py-2.5 text-xs font-semibold text-[#b4bfbc]">Cancel</button><button type="submit" disabled={editBusy} className="rounded-xl bg-[#7164e8] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-45">{editBusy ? "Saving…" : "Save changes"}</button></footer>
      </form>
    </div>}
    {connectionList && <ProfileConnectionsDialog userId={currentUserId} listType={connectionList} onClose={() => setConnectionList(null)} />}
    {settingsOpen && <div className="fixed inset-0 z-[66] flex items-center justify-center bg-black/65 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="privacy-settings-title" className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#3b4244] bg-[#171d1f] p-5 text-[#eef3f1] shadow-2xl sm:p-7">
        <header className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#aaa0ff]">Your account</p><h2 id="privacy-settings-title" className="mt-1 text-xl font-bold">Settings</h2></div><button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close settings" className="rounded-lg px-3 py-2 text-lg text-[#aab4b1] hover:bg-white/5">×</button></header>
        {settingsLoading && <p className="py-8 text-center text-sm text-[#9ca7a4]">Loading settings…</p>}
        {!settingsLoading && privacySettings && <div className="mt-5 space-y-3">
          <h3 className="text-sm font-bold text-[#dfe7e4]">Privacy</h3>
          {([
            ["last_seen_visibility", "Last seen"], ["online_visibility", "Online status"],
            ["profile_photo_visibility", "Profile photo"], ["about_visibility", "About"],
          ] as const).map(([field, label]) => <label key={field} className="flex items-center gap-4 rounded-xl border border-[#30383a] px-3 py-3 text-sm"><span className="flex-1 font-medium">{label}</span><select value={privacySettings[field]} disabled={settingsSaving} onChange={(event) => void savePrivacySetting(field, event.target.value as PrivacySettings[typeof field])} className="rounded-lg border border-[#3a4244] bg-[#101617] px-3 py-2 text-xs"><option value="everyone">Everyone</option><option value="contacts">My contacts</option><option value="nobody">Nobody</option></select></label>)}
          <label className="flex items-center gap-4 rounded-xl border border-[#30383a] px-3 py-3 text-sm"><span className="flex-1"><strong className="block font-medium">Read receipts</strong><span className="mt-1 block text-xs text-[#95a09d]">Let contacts know when you read their messages.</span></span><input type="checkbox" checked={privacySettings.read_receipts_enabled} disabled={settingsSaving} onChange={(event) => void savePrivacySetting("read_receipts_enabled", event.target.checked)} className="h-4 w-4 accent-[#9185ff]" /></label>
        </div>}
        <section className="mt-6 border-t border-[#30383a] pt-5">
          <h3 className="text-sm font-bold text-[#dfe7e4]">Your content</h3>
          <button type="button" onClick={() => { setSettingsOpen(false); setProfileTab("archived"); }} className="mt-3 flex w-full items-center gap-3 rounded-xl border border-[#30383a] px-3 py-3 text-left text-sm font-semibold hover:bg-white/5"><ChatIcon name="archive" size={17} className="text-[#9BE3C1]" /><span className="flex-1">Archived posts<small className="mt-1 block font-normal text-[#95a09d]">Posts here are hidden from your profile and the feed.</small></span><span aria-hidden="true">›</span></button>
        </section>
        {settingsError && <p role="alert" className="mt-4 rounded-xl bg-rose-950/50 px-3 py-2 text-xs text-rose-200">{settingsError}</p>}
      </section>
    </div>}
    {selectedPost && <div className="fixed inset-0 z-[62] flex items-center justify-center bg-black/70 p-3" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedPost(null); }}><div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto">{renderPost(posts.find((post) => post.id === selectedPost.id) ?? selectedPost, true)}<button type="button" onClick={() => setSelectedPost(null)} className="mt-3 w-full rounded-xl border border-white/20 py-2 text-sm font-semibold text-white">Close</button></div></div>}
  </section>;
}
