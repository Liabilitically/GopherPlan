export interface EnvConfigStatus {
  supabaseUrl: string | null;
  supabasePublishableKey: string | null;
  supabaseSecretKey: string | null;
  siteUrl: string;
  isSupabaseConfigured: boolean;
  isAdminConfigured: boolean;
}

function cleanEnv(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.startsWith("your-") ||
    trimmed === "sb_publishable_your-key-here" ||
    trimmed === "sb_secret_your-key-here" ||
    trimmed === "https://your-project-ref.supabase.co"
  ) {
    return null;
  }
  return trimmed;
}

export function getEnvStatus(): EnvConfigStatus {
  const supabaseUrl = cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabasePublishableKey = cleanEnv(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
  );
  const supabaseSecretKey = cleanEnv(process.env.SUPABASE_SECRET_KEY);
  const vercelHost =
    cleanEnv(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
    cleanEnv(process.env.VERCEL_URL);
  const siteUrl =
    cleanEnv(process.env.NEXT_PUBLIC_SITE_URL) ||
    (vercelHost ? `https://${vercelHost}` : "http://localhost:3000");

  return {
    supabaseUrl,
    supabasePublishableKey,
    supabaseSecretKey,
    siteUrl,
    isSupabaseConfigured: Boolean(supabaseUrl && supabasePublishableKey),
    isAdminConfigured: Boolean(supabaseUrl && supabaseSecretKey),
  };
}
