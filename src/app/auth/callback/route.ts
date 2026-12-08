import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next") || "/onboarding";
  const safeNext = nextParam.startsWith("/") ? nextParam : "/onboarding";

  if (code) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from("student_profiles")
            .select("onboarding_completed")
            .eq("user_id", user.id)
            .maybeSingle();

          if (!profile) {
            await supabase.from("student_profiles").upsert({
              user_id: user.id,
              email: user.email ?? null,
            });
            return NextResponse.redirect(`${origin}/onboarding`);
          }

          if (!profile.onboarding_completed && safeNext === "/onboarding") {
            return NextResponse.redirect(`${origin}/onboarding`);
          }
        }
        return NextResponse.redirect(`${origin}${safeNext}`);
      }
    }
  }

  return NextResponse.redirect(`${origin}/auth?error=auth_callback_failed`);
}
