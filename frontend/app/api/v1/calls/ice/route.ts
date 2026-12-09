import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/request";

const CACHE_HEADERS = { "Cache-Control": "no-store, private" };
const PUBLIC_STUN_SERVER: RTCIceServer = { urls: "stun:stun.l.google.com:19302" };

// coturn TURN REST authentication: the shared secret never leaves the server.
// Credentials expire after three hours, longer than the two-hour call limit.
function isValidIceServer(value: unknown): value is RTCIceServer {
  if (!value || typeof value !== "object") return false;

  const server = value as Record<string, unknown>;
  const urls = typeof server.urls === "string"
    ? [server.urls]
    : Array.isArray(server.urls)
      ? server.urls
      : [];
  if (!urls.length || !urls.every((url) => typeof url === "string" && /^(?:stun:|turns?:)/i.test(url))) return false;
  if (server.username !== undefined && typeof server.username !== "string") return false;
  if (server.credential !== undefined && typeof server.credential !== "string") return false;
  return true;
}

function hasTurnUrl(server: RTCIceServer) {
  const urls = typeof server.urls === "string" ? [server.urls] : server.urls ?? [];
  return urls.some((url) => /^turns?:/i.test(url));
}

function isValidMeteredDomain(domain: string) {
  if (!domain) return false;
  try {
    const url = new URL(`https://${domain}`);
    return url.protocol === "https:" && url.hostname.toLowerCase() === domain.toLowerCase() && url.pathname === "/";
  } catch {
    return false;
  }
}

async function getMeteredIceServers(domain: string, apiKey: string): Promise<RTCIceServer[] | null> {
  const endpoint = new URL("/api/v1/turn/credentials", `https://${domain}`);
  endpoint.searchParams.set("apiKey", apiKey);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);

  try {
    const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
    if (!response.ok) return null;

    const payload: unknown = await response.json();
    const candidateServers = Array.isArray(payload)
      ? payload
      : payload && typeof payload === "object"
        ? (payload as { iceServers?: unknown }).iceServers
        : null;
    if (!Array.isArray(candidateServers)) return null;

    const iceServers = candidateServers.filter(isValidIceServer);
    return iceServers.some(hasTurnUrl) ? iceServers : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const urls = (process.env.TURN_URLS ?? "").split(",").map((url) => url.trim()).filter(Boolean);
  const coturnSecret = process.env.TURN_SHARED_SECRET;
  const meteredDomain = process.env.METERED_DOMAIN?.trim() ?? "";
  const meteredApiKey = process.env.METERED_TURN_API_KEY?.trim() ?? "";
  const hasAnyCoturnConfig = urls.length > 0 || Boolean(coturnSecret);
  const hasValidCoturnConfig = urls.length > 0
    && Boolean(coturnSecret)
    && urls.every((url) => /^turns?:[^\s]+$/i.test(url));
  const hasAnyMeteredConfig = Boolean(meteredDomain || meteredApiKey);
  const hasValidMeteredConfig = Boolean(meteredDomain && meteredApiKey && isValidMeteredDomain(meteredDomain));

  if ((hasAnyMeteredConfig && !hasValidMeteredConfig && !hasValidCoturnConfig)
    || (hasAnyCoturnConfig && !hasValidCoturnConfig && !hasValidMeteredConfig)) {
    return NextResponse.json({ error: "TURN_MISCONFIGURED", message: "Call relay is misconfigured." }, { status: 503, headers: CACHE_HEADERS });
  }

  if (hasValidMeteredConfig) {
    const meteredIceServers = await getMeteredIceServers(meteredDomain, meteredApiKey);
    if (meteredIceServers) {
      return NextResponse.json({ iceServers: meteredIceServers }, { headers: CACHE_HEADERS });
    }
  }

  const iceServers: RTCIceServer[] = [PUBLIC_STUN_SERVER];
  if (hasValidCoturnConfig) {
    const username = `${Math.floor(Date.now() / 1000) + 3 * 60 * 60}:${auth.context.user.id}`;
    const credential = createHmac("sha1", coturnSecret!).update(username).digest("base64");
    iceServers.push({ urls, username, credential });
  }
  return NextResponse.json({ iceServers }, { headers: CACHE_HEADERS });
}
