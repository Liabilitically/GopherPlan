import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function SetupNoticeBanner({
  supabaseConfigured,
}: {
  supabaseConfigured: boolean;
}) {
  if (supabaseConfigured) return null;

  return (
    <aside
      aria-label="Environment configuration status"
      className="border-b border-[#f4a259]/70 bg-[#f4a259]/20 px-5 py-2.5"
    >
      <div className="mx-auto max-w-[84rem]">
        <Alert variant="warning" className="border-0 bg-transparent p-0 shadow-none">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#7c3e08]" aria-hidden="true" />
          <div>
            <AlertTitle className="text-xs font-semibold text-[#6c3608]">
              Supabase credentials required for authentication and database persistence
            </AlertTitle>
            <AlertDescription className="text-[#6c3608]">
              Copy .env.example to .env.local, set NEXT_PUBLIC_SUPABASE_URL,
              NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY, then apply
              supabase/migrations/202612060001_initial_schema.sql and run npm run seed.
            </AlertDescription>
          </div>
        </Alert>
      </div>
    </aside>
  );
}
