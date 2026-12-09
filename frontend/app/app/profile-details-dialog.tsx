"use client";

import { useEffect, useState } from "react";
import type { ProfileDetails } from "@/lib/supabase/database.types";
import { ProfileConnectionsDialog } from "./profile-connections-dialog";
import { ChatIcon } from "./chat-icon";

async function requestProfile<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set("Content-Type", "application/json");
  const response = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    ...init,
    headers,
  });
  const payload = await response.json().catch(() => ({})) as {
    message?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.message ?? payload.error ?? "We could not load this profile.");
  }
  return payload as T;
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "C";
}

export function ProfileDetailsDialog({
  userId,
  fallbackName,
  fallbackTag,
  fallbackAvatar,
  onClose,
}: {
  userId: string;
  fallbackName: string;
  fallbackTag: string | null;
  fallbackAvatar?: string | null;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<ProfileDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [connectionList, setConnectionList] = useState<"followers" | "following" | null>(null);

  useEffect(() => {
    let active = true;
    void requestProfile<{ profile: ProfileDetails }>(`/api/v1/profiles/${userId}?tag=${encodeURIComponent(fallbackTag ?? "")}`)
      .then(({ profile: loadedProfile }) => { if (active) setProfile(loadedProfile); })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "We could not load this profile.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [fallbackTag, userId]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (connectionList) setConnectionList(null);
        else onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [connectionList, onClose]);

  async function toggleFollow() {
    if (!profile || busy) return;
    setBusy(true);
    setError("");
    try {
      if (profile.follow_status === "received") {
        await requestProfile("/api/v1/follow-requests", {
          method: "PATCH",
          body: JSON.stringify({ requestId: profile.follow_request_id, action: "accepted" }),
        });
        const refreshed = await requestProfile<{ profile: ProfileDetails }>(`/api/v1/profiles/${userId}?tag=${encodeURIComponent(tag ?? "")}`);
        setProfile(refreshed.profile);
      } else {
        const result = await requestProfile<{ profile: ProfileDetails }>(`/api/v1/profiles/${userId}`, {
          method: "PATCH",
          body: JSON.stringify({
            action: profile.follow_status === "requested" ? "cancel" : profile.follow_status === "following" ? "unfollow" : "request",
            chatterTag: tag,
          }),
        });
        setProfile(result.profile);
      }
    } catch (followError) {
      setError(followError instanceof Error ? followError.message : "We could not update your follow.");
    } finally {
      setBusy(false);
    }
  }

  const name = profile?.display_name ?? fallbackName;
  const tag = profile?.chatter_tag ?? fallbackTag;
  const avatar = profile?.avatar_url ?? fallbackAvatar ?? undefined;

  return (
    <div className="chat-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="chat-profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-details-title">
        <header className="chat-profile-header">
          <span className="chat-settings-eyebrow">Chatterbox profile</span>
          <button type="button" className="chat-icon-button" onClick={onClose} aria-label="Close profile details"><ChatIcon name="close" size={19} /></button>
        </header>
        <div className="chat-profile-content">
          <span className="chat-profile-avatar" aria-hidden="true">
            {initials(name)}
            {/* eslint-disable-next-line @next/next/no-img-element -- Profile image URLs are short-lived Supabase signed URLs. */}
            {avatar && <img src={avatar} alt="" />}
          </span>
          <span className="chat-profile-field-label">Name</span>
          <h2 id="profile-details-title">{name}</h2>
          <p className="chat-profile-tag"><span>ChatterTag</span> {tag ? `@${tag.replace(/^@/, "")}` : "Unavailable"}</p>

          <div className="chat-profile-stats" aria-label="Follower statistics">
            <button type="button" disabled={loading || !profile?.can_view_connections} onClick={() => setConnectionList("followers")}>
              <strong>{loading ? "..." : profile?.follower_count ?? "..."}</strong>
              <span>Followers</span>
            </button>
            <button type="button" disabled={loading || !profile?.can_view_connections} onClick={() => setConnectionList("following")}>
              <strong>{loading ? "..." : profile?.following_count ?? "..."}</strong>
              <span>Following</span>
            </button>
          </div>
          {profile && !profile.can_view_connections && (
            <p className="chat-profile-unavailable" role="status">
              Follow and be accepted before browsing these lists.
            </p>
          )}

          <div className="chat-profile-bio">
            <span>Bio</span>
            <p>{loading ? "Loading profile…" : profile ? profile.about.trim() || "No bio is visible to you." : "Bio unavailable."}</p>
          </div>

          {profile && (!profile.social_available || !profile.follow_available) && (
            <p className="chat-profile-unavailable" role="status">
              {!profile.social_available
                ? "Follower counts and follow requests are unavailable right now."
                : "Follow requests are unavailable right now."}
            </p>
          )}

          {error && <p className="chat-profile-error" role="alert">{error}</p>}
          <button type="button" className="chat-profile-follow" disabled={!profile?.follow_available || loading || busy} onClick={() => void toggleFollow()}>
            {busy ? "Updating…" : profile?.follow_status === "following" ? "Following · Unfollow" : profile?.follow_status === "requested" ? "Requested · Cancel" : profile?.follow_status === "received" ? "Accept follow request" : "Follow"}
          </button>
        </div>
      </section>
      {profile && connectionList && (
        <ProfileConnectionsDialog
          userId={userId}
          listType={connectionList}
          onClose={() => setConnectionList(null)}
        />
      )}
    </div>
  );
}
