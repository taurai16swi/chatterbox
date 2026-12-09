"use client";

import { useEffect, useState } from "react";
import type { ProfileConnection } from "@/lib/supabase/database.types";

type ConnectionList = "followers" | "following";

type Props = {
  userId: string;
  listType: ConnectionList;
  onClose: () => void;
};

type ConnectionsResponse = {
  connections?: ProfileConnection[];
  hasMore?: boolean;
  message?: string;
};

export function ProfileConnectionsDialog({
  userId,
  listType,
  onClose,
}: Props) {
  const [connections, setConnections] = useState<ProfileConnection[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadFirstPage() {
      setLoading(true);
      setError("");
      setConnections([]);
      setHasMore(false);

      try {
        const query = new URLSearchParams({ type: listType, offset: "0" });
        const response = await fetch(
          `/api/v1/profiles/${encodeURIComponent(userId)}/connections?${query}`,
          { credentials: "same-origin", cache: "no-store" },
        );
        const payload = (await response.json().catch(() => null)) as
          | ConnectionsResponse
          | null;

        if (!response.ok) {
          throw new Error(payload?.message || "We could not load this list.");
        }
        if (active) {
          setConnections(payload?.connections ?? []);
          setHasMore(payload?.hasMore === true);
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "We could not load this list.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadFirstPage();
    return () => {
      active = false;
    };
  }, [userId, listType, reloadToken]);

  async function loadMore() {
    if (loadingMore || !hasMore) return;

    setLoadingMore(true);
    setError("");

    try {
      const query = new URLSearchParams({
        type: listType,
        offset: String(connections.length),
      });
      const response = await fetch(
        `/api/v1/profiles/${encodeURIComponent(userId)}/connections?${query}`,
        { credentials: "same-origin", cache: "no-store" },
      );
      const payload = (await response.json().catch(() => null)) as
        | ConnectionsResponse
        | null;

      if (!response.ok) {
        throw new Error(payload?.message || "We could not load more people.");
      }

      setConnections((current) => [
        ...current,
        ...(payload?.connections ?? []),
      ]);
      setHasMore(payload?.hasMore === true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "We could not load more people.",
      );
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const title = listType === "followers" ? "Followers" : "Following";

  return (
    <div
      className="profile-connections-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="profile-connections-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-connections-title"
      >
        <header className="profile-connections-header">
          <div>
            <p className="profile-connections-eyebrow">Chatter connections</p>
            <h2 id="profile-connections-title">{title}</h2>
          </div>
          <button
            className="profile-connections-close"
            type="button"
            onClick={onClose}
            aria-label="Close connections"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </header>

        <div className="profile-connections-list" role="list">
          {loading && (
            <p className="profile-connections-state" role="status">
              Loading {title.toLowerCase()}…
            </p>
          )}

          {!loading && error && (
            <div className="profile-connections-state" role="alert">
              <p>{error}</p>
              <button type="button" onClick={() => setReloadToken((value) => value + 1)}>
                Retry
              </button>
            </div>
          )}

          {!loading && !error && connections.length === 0 && (
            <p className="profile-connections-state">
              {listType === "followers"
                ? "No followers to show yet."
                : "Not following anyone yet."}
            </p>
          )}

          {connections.map((connection) => (
            <div
              className="profile-connection-row"
              role="listitem"
              key={connection.user_id}
            >
              <div className="profile-connection-avatar" aria-hidden="true">
                {connection.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={connection.avatar_url} alt="" />
                ) : (
                  <span>
                    {connection.display_name.trim().charAt(0).toUpperCase() ||
                      "?"}
                  </span>
                )}
              </div>
              <div className="profile-connection-copy">
                <span className="profile-connection-name">
                  {connection.display_name}
                </span>
                {connection.chatter_tag && (
                  <span className="profile-connection-tag">
                    @{connection.chatter_tag}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        {!loading && hasMore && (
          <footer className="profile-connections-footer">
            <button
              type="button"
              onClick={() => void loadMore()}
              disabled={loadingMore}
            >
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          </footer>
        )}

        {!loading && error && connections.length > 0 && (
          <p className="profile-connections-inline-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
