import "server-only";

import { createClient } from "@supabase/supabase-js";

export class SupabaseConfigurationError extends Error {
  constructor(
    readonly missingVariables: string[],
  ) {
    super("Supabase server configuration is incomplete.");
    this.name = "SupabaseConfigurationError";
  }
}

export function createSupabaseAdminClient() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    const missingVariables = [
      !supabaseUrl ? "SUPABASE_URL" : null,
      !serviceRoleKey ? "SUPABASE_SERVICE_ROLE_KEY" : null,
    ].filter((variable): variable is string => variable !== null);
    throw new SupabaseConfigurationError(missingVariables);
  }

  // Fail closed if authenticated requests and privileged writes target different
  // projects. This also prevents local testing from touching a hosted project.
  const publicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (publicUrl) {
    try {
      if (new URL(publicUrl).origin !== new URL(supabaseUrl).origin) {
        throw new Error("Supabase project mismatch");
      }
    } catch {
      throw new SupabaseConfigurationError(["SUPABASE_URL must match NEXT_PUBLIC_SUPABASE_URL"]);
    }
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}
