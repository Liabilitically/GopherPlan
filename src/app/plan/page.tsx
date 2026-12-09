import { redirect } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { GraduationPlanWorkspace } from "@/components/GraduationPlanWorkspace";
import { getStudentPortalContext } from "@/lib/student/session";
import { getAllCatalogCourses, getApprovedRequirementTagsForCourse, normalizeCourseCode } from "@/lib/catalog";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";
import { DEFAULT_PROGRAM_CODE, getCseMajorSummary } from "@/data/cse-majors";
import { getApprovedRequirementTagsForProgram } from "@/data/cse-program-specs";
import { getUpcomingGraduationTerms, resolveStudentPlan } from "@/lib/planner/solver";

async function PlanContent() {
  const ctx = await getStudentPortalContext();
  if (ctx.env.isSupabaseConfigured && !ctx.user) {
    redirect("/auth?next=/plan");
  }

  const catalogYear = ctx.profile?.catalog_year ?? "Fall 2025";
  const targetGradTerm = ctx.profile?.expected_grad_term ?? "Spring 2029";
  const maxCreditsPerSemester = ctx.profile?.max_credits_per_semester ?? 16;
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

  const savedPlanProgramId = (ctx.activePlan as { program_id?: string | null } | null)?.program_id ?? null;
  const matchingActivePlan =
    ctx.activePlan &&
    (savedPlanProgramId === ctx.profile?.program_id ||
      (!savedPlanProgramId && ctx.programCode === DEFAULT_PROGRAM_CODE))
      ? ctx.activePlan
      : null;

  const generatedPlan = resolveStudentPlan(courseInputs, matchingActivePlan, {
    programCode: ctx.programCode,
    subplanId: ctx.subplanId,
    catalogYear,
    targetGradTerm,
    maxCreditsPerSemester,
    strategy: "balanced",
    careerInterests: ctx.profile?.career_interests ?? [],
    favoriteSubjects: ctx.profile?.favorite_subjects ?? [],
    dislikedSubjects: ctx.profile?.disliked_subjects ?? [],
    excludedCourses,
    lockedAssignments,
  });

  const majorSummary = getCseMajorSummary(ctx.programCode);
  const activeSubplanLabel = ctx.subplanId
    ? majorSummary.subplans.find((s) => s.id === ctx.subplanId)?.label
    : null;
  const spec = getDegreeProgramSpec(catalogYear);
  const takenCodes = new Set(courseInputs.map((c) => normalizeCourseCode(c.course_code)));
  const availableCatalogOptions = getAllCatalogCourses()
    .filter((c) => {
      if (takenCodes.has(c.code)) return false;
      const tags =
        ctx.programCode !== DEFAULT_PROGRAM_CODE
          ? getApprovedRequirementTagsForProgram(c.code, ctx.programCode, catalogYear, ctx.subplanId)
          : getApprovedRequirementTagsForCourse(c.code, spec);
      return tags.length > 0;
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
        <div className="border-b border-zinc-200 pb-4 flex flex-wrap items-center gap-2.5">
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
            Graduation Plan
          </h1>
          <Link
            href="/settings#preferences"
            className="inline-flex items-center gap-1 rounded-full border border-[#6d001f]/25 bg-[#6d001f]/5 px-2.5 py-0.5 text-xs font-medium text-[#6d001f] hover:bg-[#6d001f]/10 transition-colors"
          >
            <span>
              {majorSummary.displayName}
              {activeSubplanLabel ? ` · ${activeSubplanLabel}` : ""}
            </span>
            <span className="underline ms-1">Switch</span>
          </Link>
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
