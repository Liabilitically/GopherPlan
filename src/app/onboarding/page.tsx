import { redirect } from "next/navigation";
import { Suspense } from "react";
import { OnboardingForm } from "@/components/OnboardingForm";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { getStudentPortalContext } from "@/lib/student/session";
import { getUpcomingGraduationTerms } from "@/lib/planner/terms";

async function OnboardingContent() {
  const ctx = await getStudentPortalContext();
  if (ctx.env.isSupabaseConfigured && !ctx.user) {
    redirect("/auth?next=/onboarding");
  }

  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <PortalNav userEmail={ctx.user?.email} />
      <main id="main-content" className="mx-auto w-full max-w-[54rem] flex-1 px-5 py-8">
        <OnboardingForm
          initialProgramCode={ctx.programCode}
          initialSubplanId={ctx.subplanId}
          initialSecondaryProgramCode={ctx.secondaryProgramCode}
          initialSecondarySubplanId={ctx.secondarySubplanId}
          initialCatalogYear={ctx.profile?.catalog_year ?? "Fall 2025"}
          initialGradTerm={ctx.profile?.expected_grad_term ?? "Spring 2029"}
          initialMaxCredits={ctx.profile?.max_credits_per_semester ?? 16}
          initialCareers={ctx.profile?.career_interests ?? []}
          initialFavoriteSubjects={ctx.profile?.favorite_subjects ?? []}
          initialDislikedSubjects={ctx.profile?.disliked_subjects ?? []}
          gradTermOptions={getUpcomingGraduationTerms(
            new Date(),
            10,
            ctx.profile?.expected_grad_term ?? "Spring 2029",
          )}
        />
      </main>
    </>
  );
}

export default function OnboardingPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="p-8 text-sm text-zinc-500">Loading academic setup...</div>}>
        <OnboardingContent />
      </Suspense>
      <PortalFooter />
    </div>
  );
}
