import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { MyCoursesManager } from "@/components/MyCoursesManager";
import { getStudentPortalContext } from "@/lib/student/session";
import { getCurrentAcademicTerm } from "@/lib/planner/terms";
import { evaluateDegreeProgress } from "@/lib/degree-engine/evaluator";

async function CoursesContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ filter?: string }>;
}) {
  const [ctx, params] = await Promise.all([getStudentPortalContext(), searchParamsPromise]);
  if (ctx.env.isSupabaseConfigured && !ctx.user) {
    redirect("/auth?next=/courses");
  }

  const validFilters = ["all", "completed", "in_progress", "transfer", "needs_review"] as const;
  const initialFilter = validFilters.includes(params.filter as (typeof validFilters)[number])
    ? (params.filter as (typeof validFilters)[number])
    : "all";

  const catalogYear = ctx.profile?.catalog_year ?? "Fall 2025";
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
  const evaluation = evaluateDegreeProgress(courseInputs, catalogYear, {
    programCode: ctx.programCode,
    subplanId: ctx.subplanId,
  });
  const secondaryEvaluation = ctx.secondaryProgramCode
    ? evaluateDegreeProgress(courseInputs, catalogYear, {
        programCode: ctx.secondaryProgramCode,
        subplanId: ctx.secondarySubplanId,
      })
    : null;

  const combinedUnappliedReasons: Record<string, string> = {};
  if (!secondaryEvaluation) {
    Object.assign(combinedUnappliedReasons, evaluation.unappliedMajorElectives);
  } else {
    for (const [code, reason] of Object.entries(evaluation.unappliedMajorElectives)) {
      if (secondaryEvaluation.unappliedMajorElectives[code]) {
        combinedUnappliedReasons[code] = reason;
      }
    }
  }

  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <PortalNav userEmail={ctx.user?.email} />
      <main id="main-content" className="mx-auto w-full max-w-[84rem] flex-1 px-5 py-7 space-y-6">
        <div className="border-b border-zinc-200 pb-4">
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
            My Courses
          </h1>
        </div>

        <MyCoursesManager
          initialCourses={ctx.courses}
          initialFilter={initialFilter}
          supabaseConfigured={ctx.env.isSupabaseConfigured}
          defaultTerm={getCurrentAcademicTerm()}
          unappliedMajorReasons={combinedUnappliedReasons}
          programCode={ctx.programCode}
          subplanId={ctx.subplanId}
          secondaryProgramCode={ctx.secondaryProgramCode}
          secondarySubplanId={ctx.secondarySubplanId}
        />
      </main>
    </>
  );
}

export default function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="p-8 text-sm text-zinc-500">Loading course history...</div>}>
        <CoursesContent searchParamsPromise={searchParams} />
      </Suspense>
      <PortalFooter />
    </div>
  );
}
