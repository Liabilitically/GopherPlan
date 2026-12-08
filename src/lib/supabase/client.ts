import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

export function createBrowserSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY
  )?.trim();

  if (
    !url ||
    !publishableKey ||
    url.startsWith("your-") ||
    url === "https://your-project-ref.supabase.co" ||
    publishableKey.startsWith("your-") ||
    publishableKey === "sb_publishable_your-key-here"
  ) {
    return null;
  }

  return createBrowserClient(url, publishableKey);
}
