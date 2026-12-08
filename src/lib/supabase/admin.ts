import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnvStatus } from "@/lib/env";

export function createAdminSupabaseClient(): SupabaseClient | null {
  const env = getEnvStatus();
  if (!env.isAdminConfigured || !env.supabaseUrl || !env.supabaseSecretKey) {
    return null;
  }

  return createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
