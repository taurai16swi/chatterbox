import type { Json } from "./database.types";

/** Limit signal fields as well as the request stream, even for authenticated users. */
export function isSignalPayload(value: unknown, signalType: string): value is Record<string, Json> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const payload = value as Record<string, unknown>;
  if (signalType === "offer" || signalType === "answer") {
    return Object.keys(payload).every((key) => ["type", "sdp"].includes(key))
      && payload.type === signalType && typeof payload.sdp === "string"
      && payload.sdp.length > 0 && new TextEncoder().encode(payload.sdp).byteLength <= 80_000;
  }
  return signalType === "candidate"
    && Object.keys(payload).every((key) => ["candidate", "sdpMid", "sdpMLineIndex", "usernameFragment"].includes(key))
    && typeof payload.candidate === "string"
    && payload.candidate.length > 0 && payload.candidate.length <= 4096
    && (payload.sdpMid === null || (typeof payload.sdpMid === "string" && payload.sdpMid.length <= 256))
    && (payload.sdpMLineIndex === null || (Number.isInteger(payload.sdpMLineIndex) && Number(payload.sdpMLineIndex) >= 0 && Number(payload.sdpMLineIndex) <= 65535))
    && (payload.usernameFragment === undefined || payload.usernameFragment === null || (typeof payload.usernameFragment === "string" && payload.usernameFragment.length <= 256));
}
