import { redirect } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { RequirementTree } from "@/components/RequirementTree";
import { StatusBadge } from "@/components/StatusBadge";
import { getStudentPortalContext } from "@/lib/student/session";
import { evaluateDegreeProgress } from "@/lib/degree-engine/evaluator";
import { getLockedPlannedCourseInputs } from "@/lib/planner/solver";
import { getCseMajorSummary } from "@/data/cse-majors";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

async function RequirementsContent() {
  const ctx = await getStudentPortalContext();
  if (ctx.env.isSupabaseConfigured && !ctx.user) {
    redirect("/auth?next=/requirements");
  }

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

  const baseEvaluation = evaluateDegreeProgress(courseInputs, catalogYear, {
    programCode: ctx.programCode,
    subplanId: ctx.subplanId,
  });
  const lockedCourseInputs = getLockedPlannedCourseInputs(
    courseInputs,
    ctx.activePlan,
    catalogYear,
    ctx.programCode,
  );
  const evaluation =
    lockedCourseInputs.length > 0
      ? evaluateDegreeProgress([...courseInputs, ...lockedCourseInputs], catalogYear, {
          programCode: ctx.programCode,
          subplanId: ctx.subplanId,
        })
      : baseEvaluation;
  const majorSummary = getCseMajorSummary(ctx.programCode);
  const activeSubplanLabel = ctx.subplanId
    ? majorSummary.subplans.find((s) => s.id === ctx.subplanId)?.label
    : null;
  const lockedMajorCredits = Math.max(
    0,
    Number(
      (evaluation.majorCredits.inProgress - baseEvaluation.majorCredits.inProgress).toFixed(2),
    ),
  );

  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <PortalNav userEmail={ctx.user?.email} />
      <main id="main-content" className="mx-auto w-full max-w-[84rem] flex-1 px-5 py-7 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
                Degree Requirements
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
            <p className="text-sm text-zinc-600">
              Major credits:{" "}
              <strong className="font-code text-[#354e1d]">
                {evaluation.majorCredits.earned}
              </strong>{" "}
              earned +{" "}
              <strong className="font-code text-[#24473c]">
                {baseEvaluation.majorCredits.inProgress}
              </strong>{" "}
              in progress
              {lockedMajorCredits > 0 ? (
                <>
                  {" "}
                  +{" "}
                  <strong className="font-code text-[#594908]">
                    {lockedMajorCredits}
                  </strong>{" "}
                  locked in plan
                </>
              ) : null}{" "}
              / <strong className="font-code text-zinc-950">{evaluation.majorCredits.required}</strong>{" "}
              required (
              <strong
                className={`font-code ${
                  evaluation.majorCredits.remaining > 0 ? "text-[#872429]" : "text-[#354e1d]"
                }`}
              >
                {evaluation.majorCredits.remaining}
              </strong>{" "}
              remaining).
            </p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={evaluation.overallStatus} />
            <Link href="/plan" className={buttonVariants({ variant: "default" })}>
              Plan Remaining Requirements
            </Link>
          </div>
        </div>

        {lockedCourseInputs.length > 0 ? (
          <Alert
            variant="locked"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#4e4008]">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#594908]" aria-hidden="true" />
              <span className="font-semibold">
                Including {lockedCourseInputs.length} locked{" "}
                {lockedCourseInputs.length === 1 ? "course" : "courses"} from Graduation Plan:
              </span>
              {lockedCourseInputs.map((lc) => (
                <Badge key={lc.course_code} variant="locked" className="gap-1 bg-white">
                  <strong>{lc.course_code}</strong>
                  <span className="text-[#594908]/80">({lc.term})</span>
                </Badge>
              ))}
            </div>
            <Link
              href="/plan"
              className="text-xs font-semibold text-[#4e4008] hover:underline shrink-0"
            >
              Manage in Graduation Plan &rarr;
            </Link>
          </Alert>
        ) : null}

        <RequirementTree categories={evaluation.categories} />
      </main>
    </>
  );
}

export default function RequirementsPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="p-8 text-sm text-zinc-500">Evaluating degree requirements...</div>}>
        <RequirementsContent />
      </Suspense>
      <PortalFooter />
    </div>
  );
}
