import { redirect } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { ExternalLink, Lock, Upload } from "lucide-react";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { RequirementTree } from "@/components/RequirementTree";
import { StatusBadge } from "@/components/StatusBadge";
import { getStudentPortalContext } from "@/lib/student/session";
import {
  evaluateDegreeProgress,
  type DegreeEvaluationResult,
} from "@/lib/degree-engine/evaluator";
import { formatProgramSelectionKey } from "@/data/cse-majors";
import { getLockedPlannedCourseInputs } from "@/lib/planner/solver";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

function MajorRequirementSection({
  titlePrefix,
  evaluation,
  baseInProgressCredits,
  lockedMajorCredits,
  standaloneHeader,
}: {
  titlePrefix?: string;
  evaluation: DegreeEvaluationResult;
  baseInProgressCredits: number;
  lockedMajorCredits: number;
  standaloneHeader?: boolean;
}) {
  return (
    <section className="space-y-4">
      {!standaloneHeader ? (
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-3 pt-2">
          <div className="space-y-1">
            <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-zinc-950">
              {titlePrefix ? `${titlePrefix}: ` : ""}
              {evaluation.programName}
            </h2>
            <p className="text-sm text-zinc-600">
              Major credits:{" "}
              <strong className="font-code text-[#354e1d]">
                {evaluation.majorCredits.earned}
              </strong>{" "}
              earned +{" "}
              <strong className="font-code text-[#24473c]">
                {baseInProgressCredits}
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
              /{" "}
              <strong className="font-code text-zinc-950">
                {evaluation.majorCredits.required}
              </strong>{" "}
              required (
              <strong
                className={`font-code ${
                  evaluation.majorCredits.remaining > 0
                    ? "text-[#872429]"
                    : "text-[#354e1d]"
                }`}
              >
                {evaluation.majorCredits.remaining}
              </strong>{" "}
              remaining).
            </p>
          </div>
          <StatusBadge status={evaluation.overallStatus} />
        </div>
      ) : null}

      <RequirementTree categories={evaluation.categories} />

      <div className="flex justify-end pt-1">
        <a
          href={evaluation.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6d001f] hover:underline"
        >
          <span>Official Catalog Source ({evaluation.programName})</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}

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

  const primaryKey = formatProgramSelectionKey(ctx.programCode, ctx.subplanId);
  const secondaryKey = ctx.secondaryProgramCode
    ? formatProgramSelectionKey(ctx.secondaryProgramCode, ctx.secondarySubplanId)
    : null;

  const lockedCourseInputs = getLockedPlannedCourseInputs(
    courseInputs,
    ctx.activePlan,
    catalogYear,
    primaryKey,
    secondaryKey,
  );
  const combinedCourses =
    lockedCourseInputs.length > 0
      ? [...courseInputs, ...lockedCourseInputs]
      : courseInputs;

  const basePrimaryEval = evaluateDegreeProgress(courseInputs, catalogYear, {
    programCode: ctx.programCode,
    subplanId: ctx.subplanId,
  });
  const evalPrimary =
    lockedCourseInputs.length > 0
      ? evaluateDegreeProgress(combinedCourses, catalogYear, {
          programCode: ctx.programCode,
          subplanId: ctx.subplanId,
        })
      : basePrimaryEval;
  const lockedPrimaryCredits = Math.max(
    0,
    Number(
      (evalPrimary.majorCredits.inProgress - basePrimaryEval.majorCredits.inProgress).toFixed(2),
    ),
  );

  const isDoubleMajor = Boolean(ctx.secondaryProgramCode);
  const baseSecondaryEval = isDoubleMajor
    ? evaluateDegreeProgress(courseInputs, catalogYear, {
        programCode: ctx.secondaryProgramCode,
        subplanId: ctx.secondarySubplanId,
      })
    : null;
  const evalSecondary = isDoubleMajor
    ? lockedCourseInputs.length > 0
      ? evaluateDegreeProgress(combinedCourses, catalogYear, {
          programCode: ctx.secondaryProgramCode,
          subplanId: ctx.secondarySubplanId,
        })
      : baseSecondaryEval
    : null;
  const lockedSecondaryCredits =
    evalSecondary && baseSecondaryEval
      ? Math.max(
          0,
          Number(
            (evalSecondary.majorCredits.inProgress - baseSecondaryEval.majorCredits.inProgress).toFixed(
              2,
            ),
          ),
        )
      : 0;

  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <PortalNav userEmail={ctx.user?.email} />
      <main id="main-content" className="mx-auto w-full max-w-[84rem] flex-1 px-5 py-7 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
          <div className="space-y-1">
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
              Degree Requirements
            </h1>
            {!isDoubleMajor ? (
              <p className="text-sm text-zinc-600">
                Major credits:{" "}
                <strong className="font-code text-[#354e1d]">
                  {evalPrimary.majorCredits.earned}
                </strong>{" "}
                earned +{" "}
                <strong className="font-code text-[#24473c]">
                  {basePrimaryEval.majorCredits.inProgress}
                </strong>{" "}
                in progress
                {lockedPrimaryCredits > 0 ? (
                  <>
                    {" "}
                    +{" "}
                    <strong className="font-code text-[#594908]">
                      {lockedPrimaryCredits}
                    </strong>{" "}
                    locked in plan
                  </>
                ) : null}{" "}
                / <strong className="font-code text-zinc-950">{evalPrimary.majorCredits.required}</strong>{" "}
                required (
                <strong
                  className={`font-code ${
                    evalPrimary.majorCredits.remaining > 0 ? "text-[#872429]" : "text-[#354e1d]"
                  }`}
                >
                  {evalPrimary.majorCredits.remaining}
                </strong>{" "}
                remaining).
              </p>
            ) : (
              <p className="text-sm text-zinc-600">
                Double Major Audit: tracking{" "}
                <strong className="text-zinc-900">{evalPrimary.programName}</strong> and{" "}
                <strong className="text-zinc-900">{evalSecondary?.programName}</strong> across separate requirement tables.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!isDoubleMajor ? (
              <StatusBadge status={evalPrimary.overallStatus} />
            ) : (
              <Link href="/upload" className={buttonVariants({ variant: "outline" })}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>APAS Reports ({[ctx.primaryReport, ctx.secondaryReport].filter(Boolean).length}/2)</span>
              </Link>
            )}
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

        <MajorRequirementSection
          titlePrefix={isDoubleMajor ? "Major 1" : undefined}
          evaluation={evalPrimary}
          baseInProgressCredits={basePrimaryEval.majorCredits.inProgress}
          lockedMajorCredits={lockedPrimaryCredits}
          standaloneHeader={!isDoubleMajor}
        />

        {isDoubleMajor && evalSecondary && baseSecondaryEval ? (
          <MajorRequirementSection
            titlePrefix="Major 2"
            evaluation={evalSecondary}
            baseInProgressCredits={baseSecondaryEval.majorCredits.inProgress}
            lockedMajorCredits={lockedSecondaryCredits}
          />
        ) : null}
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
