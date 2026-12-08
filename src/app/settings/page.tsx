import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { AccountSettingsPanel } from "@/components/AccountSettingsPanel";
import { PreferencesForm } from "@/components/PreferencesForm";
import { getStudentPortalContext } from "@/lib/student/session";
import { getUpcomingGraduationTerms } from "@/lib/planner/terms";

async function SettingsContent() {
  const ctx = await getStudentPortalContext();
  if (ctx.env.isSupabaseConfigured && !ctx.user) {
    redirect("/auth?next=/settings");
  }

  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <PortalNav userEmail={ctx.user?.email} />
      <main id="main-content" className="mx-auto w-full max-w-[64rem] flex-1 px-5 py-7 space-y-8">
        <div className="border-b border-zinc-200 pb-4 space-y-1">
          <p className="font-code text-xs font-semibold uppercase tracking-wider text-[#7a0019]">
            Preferences, Account &amp; Privacy Controls
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
            Account Settings
          </h1>
          <p className="text-sm text-zinc-600">
            Configure your planning constraints, career interests, course exclusions, and account
            privacy settings.
          </p>
        </div>

        <section id="preferences" aria-labelledby="preferences-heading" className="space-y-3">
          <div className="space-y-1">
            <h2 id="preferences-heading" className="font-editorial text-xl sm:text-2xl font-semibold text-zinc-950">
              Planning Preferences
            </h2>
            <p className="text-sm text-zinc-600">
              Tune your catalog year, target graduation semester, maximum semester credit load,
              career focus, and excluded courses.
            </p>
          </div>

          <PreferencesForm
            initialCatalogYear={ctx.profile?.catalog_year ?? "Fall 2025"}
            initialGradTerm={ctx.profile?.expected_grad_term ?? "Spring 2029"}
            initialMaxCredits={ctx.profile?.max_credits_per_semester ?? 16}
            initialStrategy={ctx.profile?.plan_style ?? "balanced"}
            initialCareers={ctx.profile?.career_interests ?? []}
            initialFavoriteSubjects={ctx.profile?.favorite_subjects ?? []}
            initialDislikedSubjects={ctx.profile?.disliked_subjects ?? []}
            initialDislikedCourses={ctx.profile?.disliked_courses ?? []}
            supabaseConfigured={ctx.env.isSupabaseConfigured}
            gradTermOptions={getUpcomingGraduationTerms(
              new Date(),
              10,
              ctx.profile?.expected_grad_term ?? "Spring 2029",
            )}
          />
        </section>

        <AccountSettingsPanel
          email={ctx.user?.email ?? null}
          supabaseConfigured={ctx.env.isSupabaseConfigured}
          latestReport={
            ctx.latestReport
              ? {
                  fileName: ctx.latestReport.file_name,
                  uploadedAt: ctx.latestReport.uploaded_at,
                }
              : null
          }
        />
      </main>
    </>
  );
}

export default function SettingsPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="p-8 text-sm text-zinc-500">Loading account settings...</div>}>
        <SettingsContent />
      </Suspense>
      <PortalFooter />
    </div>
  );
}
