import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ArrowRight, Upload, AlertTriangle, CalendarRange } from "lucide-react";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { StatusBadge } from "@/components/StatusBadge";
import { getStudentPortalContext } from "@/lib/student/session";
import { evaluateDegreeProgress } from "@/lib/degree-engine/evaluator";
import { resolveStudentPlan, type PlannedSemester } from "@/lib/planner/solver";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";

function ProgressMeter({
  label,
  earned,
  inProgress,
  required,
}: {
  label: string;
  earned: number;
  inProgress: number;
  required: number;
}) {
  const earnedPct = Math.min(100, Math.round((earned / required) * 100));
  const ipPct = Math.min(100 - earnedPct, Math.round((inProgress / required) * 100));
  const remaining = Math.max(0, Number((required - earned - inProgress).toFixed(2)));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-zinc-950">{label}</span>
        <span className="font-code text-xs text-zinc-500">
          <strong className="text-[#354e1d]">{earned}</strong> earned +{" "}
          <strong className="text-[#24473c]">{inProgress}</strong> in progress /{" "}
          <strong className="text-zinc-900">{required}</strong> cr (
          <strong className={remaining > 0 ? "text-[#872429]" : "text-[#354e1d]"}>
            {remaining} remaining
          </strong>
          )
        </span>
      </div>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 border border-zinc-200/80"
        role="progressbar"
        aria-label={label}
        aria-valuenow={Math.min(required, earned + inProgress)}
        aria-valuemin={0}
        aria-valuemax={required}
      >
        <div className="bg-[#8cb369] transition-all" style={{ width: `${earnedPct}%` }} />
        <div className="bg-[#5b8e7d] transition-all" style={{ width: `${ipPct}%` }} />
      </div>
    </div>
  );
}

async function DashboardContent() {
  const ctx = await getStudentPortalContext();
  if (ctx.env.isSupabaseConfigured && !ctx.user) {
    redirect("/auth?next=/dashboard");
  }

  const catalogYear = ctx.profile?.catalog_year ?? "Fall 2025";
  const expectedGrad = ctx.profile?.expected_grad_term ?? "Spring 2029";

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

  const hasAuditOrCourses = courseInputs.length > 0;
  const evaluation = hasAuditOrCourses
    ? evaluateDegreeProgress(courseInputs, catalogYear)
    : null;

  const completedCount = ctx.courses.filter((c) => c.status === "completed").length;
  const inProgressCount = ctx.courses.filter(
    (c) => c.status === "in_progress" || c.status === "planned",
  ).length;

  const livePlan = hasAuditOrCourses
    ? resolveStudentPlan(courseInputs, ctx.activePlan, {
        catalogYear,
        targetGradTerm: expectedGrad,
        maxCreditsPerSemester: ctx.profile?.max_credits_per_semester ?? 16,
        strategy: ctx.profile?.plan_style ?? "balanced",
        careerInterests: ctx.profile?.career_interests ?? [],
        favoriteSubjects: ctx.profile?.favorite_subjects ?? [],
        dislikedSubjects: ctx.profile?.disliked_subjects ?? [],
        excludedCourses:
          (ctx.activePlan?.excluded_courses as string[] | undefined) ??
          ctx.profile?.disliked_courses ??
          [],
        lockedAssignments:
          (ctx.activePlan?.locked_assignments as Record<string, string> | undefined) ?? {},
      })
    : null;
  const plannedSemesters: PlannedSemester[] =
    livePlan?.semesters ?? (ctx.activePlan?.semesters as PlannedSemester[] | undefined) ?? [];

  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <PortalNav userEmail={ctx.user?.email} />
      <main id="main-content" className="mx-auto w-full max-w-[84rem] flex-1 px-5 py-7 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div className="space-y-1">
            <p className="font-code text-xs font-semibold uppercase tracking-wider text-[#7a0019]">
              Academic Advising Overview
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
              Electrical Engineering B.E.E. &mdash; University of Minnesota Twin Cities
            </h1>
            <p className="text-sm text-zinc-600">
              Catalog Year: <strong className="text-zinc-950">{catalogYear}</strong> &middot;
              Target Graduation: <strong className="text-zinc-950">{expectedGrad}</strong>
              {ctx.latestReport?.overall_gpa != null ? (
                <>
                  {" "}
                  &middot; UMN GPA:{" "}
                  <strong className="font-code text-zinc-950">
                    {Number(ctx.latestReport.overall_gpa).toFixed(3)}
                  </strong>
                </>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/upload" className={buttonVariants({ variant: "outline" })}>
              <Upload className="h-4 w-4 text-[#7a0019]" aria-hidden="true" />
              <span>{hasAuditOrCourses ? "Re-upload APAS PDF" : "Upload APAS PDF"}</span>
            </Link>
            <Link href="/plan" className={buttonVariants({ variant: "default" })}>
              <CalendarRange className="h-4 w-4" aria-hidden="true" />
              <span>Open Graduation Plan</span>
            </Link>
          </div>
        </div>

        {!hasAuditOrCourses ? (
          <Card className="border-zinc-200">
            <CardContent className="p-8 sm:p-10 text-center space-y-4">
              <h2 className="font-editorial text-2xl font-semibold text-zinc-950">
                Upload your APAS PDF to populate your academic profile
              </h2>
              <p className="mx-auto max-w-[58ch] text-sm text-zinc-600">
                We will parse your completed courses, AP/transfer credits, and current enrollment
                automatically—no manual course entry required.
              </p>
              <div>
                <Link href="/upload" className={buttonVariants({ variant: "default", size: "lg" })}>
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>Upload APAS Degree Audit</span>
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : evaluation ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-zinc-200 pb-3.5">
                  <CardTitle id="progress-heading" className="font-editorial text-xl">
                    Degree Credit Progress
                  </CardTitle>
                  <StatusBadge status={evaluation.overallStatus} />
                </CardHeader>

                <CardContent className="space-y-5 pt-5">
                  <div className="space-y-4">
                    <ProgressMeter
                      label="Total Degree Credits"
                      earned={evaluation.totalDegreeCredits.earned}
                      inProgress={evaluation.totalDegreeCredits.inProgress}
                      required={evaluation.totalDegreeCredits.required}
                    />
                    <ProgressMeter
                      label="Major Credits (EE + Core Math/Science)"
                      earned={evaluation.majorCredits.earned}
                      inProgress={evaluation.majorCredits.inProgress}
                      required={evaluation.majorCredits.required}
                    />
                    <ProgressMeter
                      label="Upper-Division Major Credits at UMN (3xxx+)"
                      earned={evaluation.upperDivisionMajorCredits.earned}
                      inProgress={evaluation.upperDivisionMajorCredits.inProgress}
                      required={evaluation.upperDivisionMajorCredits.required}
                    />
                  </div>

                  <dl className="grid grid-cols-3 gap-3 border-t border-zinc-200 pt-4 text-sm">
                    <div className="rounded-md border border-zinc-200 bg-zinc-50/70 p-3">
                      <dt className="text-xs text-zinc-500">Completed Courses</dt>
                      <dd className="font-code text-lg font-semibold text-[#354e1d] mt-0.5">
                        {completedCount}
                      </dd>
                    </div>
                    <div className="rounded-md border border-zinc-200 bg-zinc-50/70 p-3">
                      <dt className="text-xs text-zinc-500">In Progress / FT</dt>
                      <dd className="font-code text-lg font-semibold text-[#24473c] mt-0.5">
                        {inProgressCount}
                      </dd>
                    </div>
                    <div className="rounded-md border border-zinc-200 bg-zinc-50/70 p-3">
                      <dt className="text-xs text-zinc-500">Tech Electives Needed</dt>
                      <dd
                        className={`font-code text-lg font-semibold mt-0.5 ${
                          evaluation.outstandingSummary.remainingTechElectiveCreditsNeeded > 0
                            ? "text-[#872429]"
                            : "text-[#354e1d]"
                        }`}
                      >
                        {evaluation.outstandingSummary.remainingTechElectiveCreditsNeeded} cr
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-zinc-200 pb-3.5">
                  <CardTitle id="outstanding-heading" className="font-editorial text-xl">
                    Requirement Category Summary
                  </CardTitle>
                  <Link href="/requirements" className="text-xs font-semibold text-[#7a0019] hover:underline">
                    Full Audit Breakdown &rarr;
                  </Link>
                </CardHeader>

                <CardContent className="pt-2">
                  <ul className="divide-y divide-zinc-200/80 list-none p-0 m-0">
                    {evaluation.categories.map((cat) => (
                      <li key={cat.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                        <div>
                          <p className="font-medium text-zinc-950">{cat.title}</p>
                          {cat.requiredCredits != null ? (
                            <p className="font-code text-xs text-zinc-500">
                              {cat.earnedCredits} earned + {cat.inProgressCredits} IP / {cat.requiredCredits} cr
                            </p>
                          ) : null}
                        </div>
                        <StatusBadge status={cat.status} />
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6 lg:col-span-5">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-zinc-200 pb-3.5">
                  <CardTitle id="plan-preview-heading" className="font-editorial text-xl">
                    Active Graduation Plan
                  </CardTitle>
                  {livePlan ? (
                    <StatusBadge
                      status={livePlan.isFeasible ? "complete" : "needs_review"}
                      customLabel={livePlan.isFeasible ? "Feasible" : "Needs Adjustment"}
                    />
                  ) : ctx.activePlan ? (
                    <StatusBadge
                      status={ctx.activePlan.is_feasible ? "complete" : "needs_review"}
                      customLabel={ctx.activePlan.is_feasible ? "Feasible" : "Needs Adjustment"}
                    />
                  ) : null}
                </CardHeader>

                <CardContent className="pt-4">
                  {plannedSemesters.length > 0 ? (
                    <div className="space-y-3">
                      {plannedSemesters
                        .filter((sem) => sem.season !== "Summer" || sem.courses.length > 0)
                        .slice(0, 3)
                        .map((sem) => (
                          <div key={sem.term} className="rounded-md border border-zinc-200/80 bg-zinc-50/50 p-3">
                            <div className="flex items-center justify-between text-xs font-semibold text-zinc-950 mb-1.5">
                              <span>{sem.term}</span>
                              <span className="font-code text-zinc-500">{sem.totalCredits} cr</span>
                            </div>
                            <ul className="space-y-1 text-xs text-zinc-600 list-none p-0 m-0">
                              {sem.courses.map((c) => (
                                <li key={c.courseCode} className="flex items-center justify-between gap-2">
                                  <span>
                                    <strong className="font-code text-zinc-950">{c.courseCode}</strong> &mdash; {c.title}
                                  </span>
                                  <span className="font-code shrink-0 text-zinc-500">{c.credits} cr</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      <Link
                        href="/plan"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7a0019] hover:underline pt-1"
                      >
                        <span>Review &amp; edit graduation plan</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>
                  ) : (
                    <Alert variant="warning">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      <AlertDescription>
                        No active graduation plan saved yet. Open Graduation Plan to generate one.
                      </AlertDescription>
                    </Alert>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ) : null}
      </main>
    </>
  );
}

export default function DashboardPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="p-8 text-sm text-zinc-500">Loading academic overview...</div>}>
        <DashboardContent />
      </Suspense>
      <PortalFooter />
    </div>
  );
}
