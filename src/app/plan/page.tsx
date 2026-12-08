import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { GraduationPlanWorkspace } from "@/components/GraduationPlanWorkspace";
import { InfoTip } from "@/components/ui/info-tip";
import { getStudentPortalContext } from "@/lib/student/session";
import { getAllCatalogCourses, getApprovedRequirementTagsForCourse, normalizeCourseCode } from "@/lib/catalog";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";
import { getUpcomingGraduationTerms, resolveStudentPlan } from "@/lib/planner/solver";

async function PlanContent() {
  const ctx = await getStudentPortalContext();
  if (ctx.env.isSupabaseConfigured && !ctx.user) {
    redirect("/auth?next=/plan");
  }

  const catalogYear = ctx.profile?.catalog_year ?? "Fall 2025";
  const targetGradTerm = ctx.profile?.expected_grad_term ?? "Spring 2029";
  const maxCreditsPerSemester = ctx.profile?.max_credits_per_semester ?? 16;
  const strategy = ctx.profile?.plan_style ?? "balanced";
  const lockedAssignments =
    (ctx.activePlan?.locked_assignments as Record<string, string> | undefined) ?? {};
  const excludedCourses =
    (ctx.activePlan?.excluded_courses as string[] | undefined) ??
    ctx.profile?.disliked_courses ??
    [];

  const courseInputs = ctx.courses.map((c) => ({
    course_code: c.course_code,
    title: c.title,
    credits: Number(c.credits),
    grade: c.grade,
    term: c.term,
    status: c.status,
    credit_source: c.credit_source,
    applied_requirements: c.applied_requirements ?? [],
  }));

  const generatedPlan = resolveStudentPlan(courseInputs, ctx.activePlan, {
    catalogYear,
    targetGradTerm,
    maxCreditsPerSemester,
    strategy,
    careerInterests: ctx.profile?.career_interests ?? [],
    favoriteSubjects: ctx.profile?.favorite_subjects ?? [],
    dislikedSubjects: ctx.profile?.disliked_subjects ?? [],
    excludedCourses,
    lockedAssignments,
  });

  const spec = getDegreeProgramSpec(catalogYear);
  const takenCodes = new Set(courseInputs.map((c) => normalizeCourseCode(c.course_code)));
  const availableCatalogOptions = getAllCatalogCourses()
    .filter((c) => {
      if (takenCodes.has(c.code)) return false;
      return getApprovedRequirementTagsForCourse(c.code, spec).length > 0;
    })
    .map((c) => ({
      code: c.code,
      title: c.title,
      credits: c.credits_min > 0 ? c.credits_min : 3,
    }));

  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <PortalNav userEmail={ctx.user?.email} />
      <main id="main-content" className="mx-auto w-full max-w-[84rem] flex-1 px-5 py-7 space-y-6">
        <div className="border-b border-zinc-200 pb-4 space-y-1">
          <p className="font-code text-xs font-semibold uppercase tracking-wider text-[#7a0019]">
            Semester-by-Semester Planner &middot; {catalogYear}
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
            Personalized Graduation Plan
          </h1>
          <div className="flex items-center gap-1.5 text-sm text-zinc-500">
            <span>Schedule courses across semesters including optional summer terms.</span>
            <InfoTip label="How the planner works" title="Deterministic Degree Planner">
              <p>
                Built from your audit, prerequisites, course offerings, and GopherGrades history.
                Use each course&apos;s <strong className="text-zinc-900">i</strong> icon to view
                rationale, prerequisites, and grade distributions.
              </p>
            </InfoTip>
          </div>
        </div>

        <GraduationPlanWorkspace
          initialPlan={generatedPlan}
          initialCourses={courseInputs}
          initialCareerInterests={ctx.profile?.career_interests ?? []}
          initialLockedAssignments={lockedAssignments}
          initialExcludedCourses={excludedCourses}
          availableCatalogOptions={availableCatalogOptions}
          hasCourses={courseInputs.length > 0}
          supabaseConfigured={ctx.env.isSupabaseConfigured}
          gradTermOptions={getUpcomingGraduationTerms(new Date(), 10, targetGradTerm)}
        />
      </main>
    </>
  );
}

export default function PlanPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="p-8 text-sm text-zinc-500">Building graduation plan...</div>}>
        <PlanContent />
      </Suspense>
      <PortalFooter />
    </div>
  );
}
