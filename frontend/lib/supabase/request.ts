import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { createSupabaseServerClient } from "./server";

export type AuthenticatedContext = {
  supabase: SupabaseClient<Database>;
  user: User;
  accessToken: string;
};

export async function getAuthenticatedContext(): Promise<
  | { context: AuthenticatedContext; response?: never }
  | { context?: never; response: NextResponse }
> {
  let supabase: SupabaseClient<Database>;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return {
      response: NextResponse.json(
        { error: "SERVICE_UNAVAILABLE", message: "Messaging is not configured locally." },
        { status: 503 },
      ),
    };
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (sessionError || !accessToken) {
    return {
      response: NextResponse.json(
        { error: "UNAUTHENTICATED", message: "Please sign in to continue." },
        { status: 401 },
      ),
    };
  }

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user || data.user.id !== sessionData.session?.user.id) {
    return {
      response: NextResponse.json(
        { error: "UNAUTHENTICATED", message: "Please sign in to continue." },
        { status: 401 },
      ),
    };
  }

  return { context: { supabase, user: data.user, accessToken } };
}

export async function readJsonBody(
  request: Request,
  maxBytes = 16_384,
): Promise<Record<string, unknown> | null> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) return null;

  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const body: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return null;
    }
    return body as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

export function databaseErrorResponse(
  message = "We could not complete that request. Please try again.",
) {
  return NextResponse.json(
    { error: "DATABASE_ERROR", message },
    { status: 503 },
  );
}
