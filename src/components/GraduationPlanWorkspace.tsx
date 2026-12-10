"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Lock,
  Unlock,
  Ban,
  RefreshCw,
  FileDown,
  CheckCircle2,
  AlertTriangle,
  Plus,
  RotateCcw,
  ArrowLeftRight,
  Search,
  X,
  Info,
  Loader2,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type {
  GeneratedGraduationPlan,
  MinimalPlanSemesterInput,
  PlannedCourseItem,
} from "@/lib/planner/solver";
import type { StudentCourseInput } from "@/lib/degree-engine/evaluator";
import { getUpcomingGraduationTerms, parseTermOrdinal } from "@/lib/planner/terms";
import {
  getAddableCourseOptionsAsync,
  getEligibleReplacementOptionsAsync,
  type ReplacementCandidateOption,
} from "@/lib/planner/replacements";
import { getSummerOfferingStatus } from "@/lib/catalog";
import { downloadGraduationPlanPdf } from "@/lib/planner/pdf-export";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { InfoTip } from "@/components/ui/info-tip";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

function OfferingBadge({
  pattern,
  confidence,
}: {
  pattern: string;
  confidence: PlannedCourseItem["offeringConfidence"];
}) {
  if (confidence === "verified_catalog") {
    return <Badge variant="complete">Catalog: {pattern}</Badge>;
  }
  if (confidence === "inferred_gophergrades") {
    return <Badge variant="progress">Inferred: {pattern}</Badge>;
  }
  return <Badge variant="partial">Offering Unverified</Badge>;
}

type CoursePickerState =
  | { mode: "add"; term: string }
  | { mode: "replace"; term: string; course: PlannedCourseItem }
  | null;

export function GraduationPlanWorkspace({
  initialPlan,
  initialCourses,
  initialCareerInterests = [],
  initialLockedAssignments,
  initialExcludedCourses,
  hasCourses,
  supabaseConfigured,
  gradTermOptions,
}: {
  initialPlan: GeneratedGraduationPlan;
  initialCourses: StudentCourseInput[];
  initialCareerInterests?: string[];
  initialLockedAssignments: Record<string, string>;
  initialExcludedCourses: string[];
  availableCatalogOptions?: Array<{ code: string; title: string; credits: number }>;
  hasCourses: boolean;
  supabaseConfigured: boolean;
  gradTermOptions?: string[];
}) {
  const router = useRouter();
  const [plan, setPlan] = useState<GeneratedGraduationPlan>(initialPlan);
  const [targetGradTerm, setTargetGradTerm] = useState(initialPlan.targetGradTerm);
  const termOptions =
    gradTermOptions && gradTermOptions.length > 0
      ? gradTermOptions
      : getUpcomingGraduationTerms(new Date(), 10, initialPlan.targetGradTerm);

  const [maxCreditsInput, setMaxCreditsInput] = useState(
    String(initialPlan.maxCreditsPerSemester),
  );
  const [lockedAssignments, setLockedAssignments] =
    useState<Record<string, string>>(initialLockedAssignments);
  const [excludedCourses, setExcludedCourses] = useState<string[]>(initialExcludedCourses);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warningNotice, setWarningNotice] = useState<string | null>(null);
  const [expandedInfoKeys, setExpandedInfoKeys] = useState<Set<string>>(() => new Set());

  // Unified Add / Replace Course Modal state
  const [coursePicker, setCoursePicker] = useState<CoursePickerState>(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerFilter, setPickerFilter] = useState<"all" | "exact" | "ready">("all");
  const [pickerOptions, setPickerOptions] = useState<ReplacementCandidateOption[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const pickerDialogRef = useRef<HTMLDialogElement>(null);
  const pickerSearchInputRef = useRef<HTMLInputElement>(null);

  const parsedCreditsNum = Number(maxCreditsInput);
  const showInputCounselorNote =
    maxCreditsInput.trim() !== "" && Number.isFinite(parsedCreditsNum) && parsedCreditsNum > 20;

  const commitMaxCredits = (): number => {
    const raw = Number(maxCreditsInput);
    const normalized =
      !maxCreditsInput.trim() || !Number.isFinite(raw)
        ? 16
        : Math.min(24, Math.max(6, Math.round(raw)));
    setMaxCreditsInput(String(normalized));
    return normalized;
  };

  useEffect(() => {
    const dlg = pickerDialogRef.current;
    if (!dlg) return;
    if (coursePicker && !dlg.open) dlg.showModal();
    else if (!coursePicker && dlg.open) dlg.close();
  }, [coursePicker]);

  useEffect(() => {
    if (!coursePicker) return;
    let cancelled = false;
    const isCancelled = () => cancelled;

    const loadOptions = async () => {
      const computed =
        coursePicker.mode === "replace"
          ? await getEligibleReplacementOptionsAsync(
              {
                targetCourseCode: coursePicker.course.courseCode,
                targetTerm: coursePicker.term,
                plan,
                existingCourses: initialCourses,
                careerInterests: initialCareerInterests,
              },
              isCancelled,
            )
          : await getAddableCourseOptionsAsync(
              {
                targetTerm: coursePicker.term,
                plan,
                existingCourses: initialCourses,
                careerInterests: initialCareerInterests,
              },
              isCancelled,
            );
      if (!cancelled) {
        setPickerOptions(computed);
        setPickerLoading(false);
        requestAnimationFrame(() => {
          pickerSearchInputRef.current?.focus();
        });
      }
    };

    void loadOptions();

    return () => {
      cancelled = true;
    };
  }, [coursePicker, plan, initialCourses, initialCareerInterests]);

  const filteredPickerOptions = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const compactQ = q.replace(/\s+/g, "");
    return pickerOptions.filter((opt) => {
      if (pickerFilter === "exact" && opt.matchLevel !== "exact_fit") return false;
      if (
        pickerFilter === "ready" &&
        (!opt.offeredInTargetSeason || !opt.prerequisitesMetForTerm)
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = `${opt.courseCode} ${opt.title} ${opt.description} ${opt.prerequisites} ${opt.satisfiesRequirements.join(" ")} ${opt.advisoryNotes.join(" ")}`.toLowerCase();
      return (
        haystack.includes(q) ||
        opt.courseCode.toLowerCase().replace(/\s+/g, "").includes(compactQ)
      );
    });
  }, [pickerOptions, pickerQuery, pickerFilter]);

  const serializeSemesters = (): MinimalPlanSemesterInput[] =>
    plan.semesters.map((s) => ({
      term: s.term,
      season: s.season,
      year: s.year,
      courses: s.courses.map((c) => ({
        courseCode: c.courseCode,
        title: c.title,
        credits: c.credits,
        satisfiesRequirements: c.satisfiesRequirements,
        whyRecommended: c.whyRecommended,
        locked: c.locked,
        isPlaceholder: c.isPlaceholder,
        alreadyEnrolled: c.alreadyEnrolled,
      })),
    }));

  const mutatePlanApi = async (
    payload: Record<string, unknown>,
    successMessage: string,
    summerWarning: string | null = null,
  ) => {
    const resolvedMax = commitMaxCredits();
    setBusy(true);
    setError(null);
    setNotice(null);
    setWarningNotice(null);
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programCode: plan.programCode,
          subplanId: plan.subplanId,
          secondaryProgramCode: plan.secondaryProgramCode ?? null,
          secondarySubplanId: plan.secondarySubplanId ?? null,
          strategy: "balanced",
          targetGradTerm,
          maxCreditsPerSemester: resolvedMax,
          lockedAssignments,
          excludedCourses,
          save: true,
          ...payload,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not update graduation plan.");
      } else {
        setPlan(json.plan);
        if (json.lockedAssignments) setLockedAssignments(json.lockedAssignments);
        if (json.excludedCourses) setExcludedCourses(json.excludedCourses);
        if (summerWarning) {
          setWarningNotice(summerWarning);
        } else {
          setNotice(successMessage);
        }
        router.refresh();
      }
    } catch {
      setError("Network error updating graduation plan.");
    } finally {
      setBusy(false);
    }
  };

  const regenerate = async (overrides?: {
    targetGradTerm?: string;
    maxCreditsPerSemester?: number;
    lockedAssignments?: Record<string, string>;
    excludedCourses?: string[];
    message?: string;
  }) => {
    const nextTarget = overrides?.targetGradTerm ?? targetGradTerm;
    const nextMax = overrides?.maxCreditsPerSemester ?? commitMaxCredits();
    const nextLocked = overrides?.lockedAssignments ?? lockedAssignments;
    const nextExcluded = overrides?.excludedCourses ?? excludedCourses;

    setTargetGradTerm(nextTarget);
    setMaxCreditsInput(String(nextMax));
    setLockedAssignments(nextLocked);
    setExcludedCourses(nextExcluded);

    await mutatePlanApi(
      {
        mode: "generate",
        strategy: "balanced",
        targetGradTerm: nextTarget,
        maxCreditsPerSemester: nextMax,
        lockedAssignments: nextLocked,
        excludedCourses: nextExcluded,
      },
      overrides?.message ?? "Graduation plan updated and saved.",
    );
  };

  const handleSetAllLocked = async (lockAll: boolean) => {
    await mutatePlanApi(
      {
        mode: lockAll ? "lock_all" : "unlock_all",
        currentSemesters: serializeSemesters(),
      },
      lockAll
        ? "Locked all planned courses into their current semesters."
        : "Unlocked all planned courses.",
    );
  };

  const handleSetSemesterLocked = async (term: string, lockTerm: boolean) => {
    await mutatePlanApi(
      {
        mode: lockTerm ? "lock_all" : "unlock_all",
        term,
        currentSemesters: serializeSemesters(),
      },
      lockTerm
        ? `Locked all planned courses in ${term}.`
        : `Unlocked all planned courses in ${term}.`,
    );
  };

  const buildSummerWarning = (courseCode: string, term: string): string | null => {
    if (parseTermOrdinal(term)?.season !== "Summer") return null;
    if (getSummerOfferingStatus(courseCode) === "verified_summer") return null;
    return `Scheduled ${courseCode} in ${term}. We don't have official Summer offering confirmation for ${courseCode}—please verify availability in Schedule Builder or MyU.`;
  };

  const handleToggleLock = (courseCode: string, term: string, currentlyLocked: boolean) => {
    const next = { ...lockedAssignments };
    if (currentlyLocked) {
      delete next[courseCode];
    } else {
      next[courseCode] = term;
    }
    regenerate({
      lockedAssignments: next,
      message: currentlyLocked
        ? `Unlocked ${courseCode} for automatic scheduling.`
        : `Locked ${courseCode} into ${term}.`,
    });
  };

  const handleMoveCourse = (courseCode: string, newTerm: string) => {
    const summerWarn = buildSummerWarning(courseCode, newTerm);
    mutatePlanApi(
      {
        mode: "add",
        addCode: courseCode,
        term: newTerm,
        currentSemesters: serializeSemesters(),
      },
      `Moved and locked ${courseCode} into ${newTerm}.`,
      summerWarn,
    );
  };

  const handleExcludeCourse = async (courseCode: string) => {
    await mutatePlanApi(
      {
        mode: "exclude",
        excludeCode: courseCode,
        currentSemesters: serializeSemesters(),
      },
      `Excluded ${courseCode} and emptied its spot in your plan.`,
    );
  };

  const openCoursePicker = (nextState: NonNullable<CoursePickerState>) => {
    setPickerQuery("");
    setPickerFilter(nextState.mode === "replace" ? "exact" : "all");
    setPickerOptions([]);
    setPickerLoading(true);
    setCoursePicker(nextState);
  };

  const handleConfirmPicker = async (selectedCode: string) => {
    if (!coursePicker) return;
    const term = coursePicker.term;
    const summerWarn = buildSummerWarning(selectedCode, term);

    if (coursePicker.mode === "replace") {
      const oldCode = coursePicker.course.courseCode;
      setCoursePicker(null);
      await mutatePlanApi(
        {
          mode: "replace",
          oldCode,
          newCode: selectedCode,
          term,
          currentSemesters: serializeSemesters(),
        },
        `Replaced ${oldCode} with ${selectedCode} in ${term}.`,
        summerWarn,
      );
      return;
    }

    setCoursePicker(null);
    await mutatePlanApi(
      {
        mode: "add",
        addCode: selectedCode,
        term,
        currentSemesters: serializeSemesters(),
      },
      `Added ${selectedCode} to ${term}.`,
      summerWarn,
    );
  };

  const handleRestoreExcluded = async (courseCode: string) => {
    const nextExcluded = excludedCourses.filter((c) => c !== courseCode);
    setExcludedCourses(nextExcluded);
    await mutatePlanApi(
      {
        mode: "custom",
        excludedCourses: nextExcluded,
        currentSemesters: serializeSemesters(),
      },
      `Restored ${courseCode} to eligible courses. Use Add Course, Replace, or Regenerate Plan to schedule it.`,
    );
  };

  const toggleCourseInfo = (key: string) => {
    setExpandedInfoKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const semesterTerms = plan.semesters.map((s) => s.term);
  const overloadSemesters = plan.semesters.filter((s) => s.totalCredits > 20);
  const lockablePlannedCourses = plan.semesters.flatMap((s) =>
    s.courses.filter((c) => !c.alreadyEnrolled),
  );
  const hasLockableCourses = lockablePlannedCourses.length > 0;
  const allPlannedLocked =
    hasLockableCourses && lockablePlannedCourses.every((c) => c.locked);

  return (
    <div className="space-y-5">
      {!hasCourses ? (
        <Alert variant="warning" className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-editorial text-base font-semibold text-[#6c3608]">
              Showing baseline catalog plan (no APAS uploaded yet)
            </h2>
            <p className="text-xs text-[#6c3608]/90">
              Upload your APAS PDF to include completed and enrolled coursework.
            </p>
          </div>
          <Link href="/upload" className={buttonVariants({ variant: "default", size: "sm" })}>
            Upload APAS PDF
          </Link>
        </Alert>
      ) : null}

      {/* Planner Controls */}
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="plan-grad-term" className="text-xs text-zinc-600">
                  Target Graduation
                </Label>
                <Select
                  id="plan-grad-term"
                  value={targetGradTerm}
                  onChange={(e) => setTargetGradTerm(e.target.value)}
                  className="h-9 min-h-9 w-auto py-1 px-2.5 text-xs"
                >
                  {termOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-0.5">
                  <Label htmlFor="plan-max-cr" className="text-xs text-zinc-600">
                    Max Cr / Sem
                  </Label>
                  <InfoTip label="Semester credit cap policy" title="Credit Limit Policy">
                    <p>
                      Enter 6–24 credits per semester. Taking over 20 credits requires consulting
                      with your academic counselor.
                    </p>
                  </InfoTip>
                </div>
                <Input
                  id="plan-max-cr"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={maxCreditsInput}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) setMaxCreditsInput(e.target.value);
                  }}
                  onBlur={commitMaxCredits}
                  className="h-9 w-20 font-code text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="default"
                size="sm"
                disabled={busy || !supabaseConfigured}
                onClick={() => regenerate()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{busy ? "Solving..." : "Regenerate Plan"}</span>
              </Button>

              <Button
                variant={allPlannedLocked ? "outline-locked" : "outline"}
                size="sm"
                disabled={busy || !supabaseConfigured || !hasLockableCourses}
                onClick={() => handleSetAllLocked(!allPlannedLocked)}
              >
                {allPlannedLocked ? (
                  <>
                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Unlock All</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Lock All</span>
                  </>
                )}
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadGraduationPlanPdf(plan)}
              >
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download PDF</span>
              </Button>
            </div>
          </div>

          {showInputCounselorNote ? (
            <Alert variant="warning" className="py-2.5">
              <AlertTriangle className="h-4 w-4 text-[#7c3e08] shrink-0" aria-hidden="true" />
              <AlertDescription>
                Setting max credits over 20 requires consulting with your academic counselor before
                registering for overload coursework.
              </AlertDescription>
            </Alert>
          ) : null}

          {excludedCourses.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3 text-xs">
              {excludedCourses.map((code) => (
                <Badge key={`excl-${code}`} variant="outstanding" className="gap-1.5 py-1 px-2.5">
                  <Ban className="h-3 w-3" aria-hidden="true" />
                  <span>
                    Excluded: <strong className="font-code">{code}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRestoreExcluded(code)}
                    aria-label={`Restore ${code}`}
                    className="ms-1 inline-flex items-center gap-0.5 font-semibold underline hover:no-underline"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Restore
                  </button>
                </Badge>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div aria-live="polite" className="space-y-2">
        {error ? (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {warningNotice && !error ? (
          <Alert variant="warning">
            <AlertTriangle className="h-4 w-4 text-[#7c3e08] shrink-0" aria-hidden="true" />
            <AlertDescription>{warningNotice}</AlertDescription>
          </Alert>
        ) : null}
        {notice && !error && !warningNotice ? (
          <Alert variant="success">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {/* Counselor Overload Notice for Plan Semesters > 20 credits */}
      {overloadSemesters.length > 0 ? (
        <Alert variant="warning">
          <AlertTriangle className="h-4 w-4 text-[#7c3e08] shrink-0" aria-hidden="true" />
          <AlertDescription>
            <strong>Counselor Consultation Required:</strong>{" "}
            {overloadSemesters.map((s) => `${s.term} (${s.totalCredits} cr)`).join(", ")}{" "}
            {overloadSemesters.length === 1 ? "exceeds" : "exceed"} 20 credits. Consult with your
            academic counselor before taking over 20 credits in a semester.
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Compact Feasibility Banner */}
      {plan.isFeasible ? (
        <Alert
          variant="success"
          aria-label="Degree plan verification status"
          className="flex flex-wrap items-center justify-between gap-3 py-3"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-[#354e1d] shrink-0" aria-hidden="true" />
            <p className="text-xs sm:text-sm text-[#2d4319]">
              <strong>Valid plan through {plan.targetGradTerm}</strong>{" "}
              <span className="text-[#354e1d]/90">
                &middot;{" "}
                <span className="font-code">{plan.totalPlannedCredits} cr</span> planned
              </span>
            </p>
            <InfoTip label="Post-plan credit breakdown" title="Degree Totals After Plan">
              <p>
                {plan.secondaryPostPlanEvaluation ? `${plan.postPlanEvaluation.programName} credits:` : "Major credits:"}{" "}
                <strong className="font-code text-zinc-900">
                  {plan.postPlanEvaluation.majorCredits.earned +
                    plan.postPlanEvaluation.majorCredits.inProgress}
                  /{plan.postPlanEvaluation.majorCredits.required} cr
                </strong>
              </p>
              {plan.secondaryPostPlanEvaluation ? (
                <p>
                  {plan.secondaryPostPlanEvaluation.programName} credits:{" "}
                  <strong className="font-code text-zinc-900">
                    {plan.secondaryPostPlanEvaluation.majorCredits.earned +
                      plan.secondaryPostPlanEvaluation.majorCredits.inProgress}
                    /{plan.secondaryPostPlanEvaluation.majorCredits.required} cr
                  </strong>
                </p>
              ) : null}
              <p>
                Total degree credits:{" "}
                <strong className="font-code text-zinc-900">
                  {plan.postPlanEvaluation.totalDegreeCredits.earned +
                    plan.postPlanEvaluation.totalDegreeCredits.inProgress}
                  /{Math.max(
                    plan.postPlanEvaluation.totalDegreeCredits.required,
                    plan.secondaryPostPlanEvaluation?.totalDegreeCredits.required ?? 0,
                  )}{" "}
                  cr
                </strong>
              </p>
            </InfoTip>
          </div>
          <StatusBadge status="complete" customLabel="All Rules Satisfied" />
        </Alert>
      ) : (
        <Alert variant="destructive" role="alert" className="p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[#872429]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h2 className="font-editorial text-base font-semibold">
                {plan.interestConflict
                  ? "Could not generate a valid plan matching your profile interests"
                  : "Plan does not yet satisfy all graduation requirements"}
              </h2>
            </div>
            {plan.interestConflict ? (
              <Link
                href="/settings#preferences"
                className={buttonVariants({
                  variant: "outline-destructive",
                  size: "xs",
                })}
              >
                Edit Profile Interests &rarr;
              </Link>
            ) : null}
          </div>
          {plan.interestConflict && plan.interestConflict.activeInterests.length > 0 ? (
            <p className="text-xs font-medium text-[#721f24]">
              Active profile preferences:{" "}
              {plan.interestConflict.activeInterests.join(" · ")}
            </p>
          ) : null}
          <ul className="space-y-1 text-xs text-[#721f24] list-disc ps-5">
            {plan.feasibilityNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </Alert>
      )}

      {/* Semester-by-Semester Schedule */}
      <div className="space-y-4">
        {plan.semesters.map((sem) => {
          const isEmptySummer = sem.season === "Summer" && sem.courses.length === 0;

          if (isEmptySummer) {
            return (
              <Card
                key={sem.term}
                className="overflow-hidden border-dashed border-zinc-300/90"
              >
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-zinc-200/70 bg-zinc-100/80 px-5 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-zinc-500">
                    <span className="font-editorial text-sm font-semibold text-zinc-700">
                      {sem.term}
                    </span>
                    <span>&middot; Optional summer term</span>
                    <InfoTip label={`About ${sem.term}`} title="Optional Summer Semester">
                      <p>
                        Courses are not auto-scheduled into Summer by default. Use Add Course or the
                        term selector on any planned course to move one here.
                      </p>
                    </InfoTip>
                  </div>
                </CardHeader>
                <CardFooter className="bg-white p-0">
                  <button
                    type="button"
                    disabled={busy || !supabaseConfigured}
                    onClick={() => openCoursePicker({ mode: "add", term: sem.term })}
                    className="my-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 disabled:pointer-events-none disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Course to {sem.term}</span>
                  </button>
                </CardFooter>
              </Card>
            );
          }

          return (
            <Card
              key={sem.term}
              aria-labelledby={`sem-heading-${sem.term.replace(/\s+/g, "-")}`}
              className="overflow-hidden"
            >
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-100/90 px-5 py-3">
                <div className="flex items-center gap-2.5">
                  <CardTitle
                    id={`sem-heading-${sem.term.replace(/\s+/g, "-")}`}
                    className="font-editorial text-lg font-semibold text-zinc-950"
                  >
                    {sem.term}
                  </CardTitle>
                  <span className="text-xs text-zinc-500">
                    {sem.courses.length} {sem.courses.length === 1 ? "course" : "courses"}
                  </span>
                  {sem.season === "Summer" ? (
                    <Badge variant="outline" className="bg-white text-zinc-600">
                      Summer Term
                    </Badge>
                  ) : null}
                  {sem.totalCredits > 20 ? (
                    <Badge variant="partial" className="gap-1">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      <span>&gt;20 cr &middot; Consult Counselor</span>
                    </Badge>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  {(() => {
                    const lockableInSem = sem.courses.filter((c) => !c.alreadyEnrolled);
                    const allSemLocked =
                      lockableInSem.length > 0 && lockableInSem.every((c) => c.locked);
                    if (lockableInSem.length === 0) return null;
                    return (
                      <Button
                        type="button"
                        variant={allSemLocked ? "outline-locked" : "outline"}
                        size="xs"
                        disabled={busy || !supabaseConfigured}
                        aria-label={
                          allSemLocked
                            ? `Unlock all planned courses in ${sem.term}`
                            : `Lock all planned courses in ${sem.term}`
                        }
                        onClick={() => handleSetSemesterLocked(sem.term, !allSemLocked)}
                      >
                        {allSemLocked ? (
                          <>
                            <Unlock className="h-3 w-3" aria-hidden="true" />
                            <span>Unlock Term</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            <span>Lock Term</span>
                          </>
                        )}
                      </Button>
                    );
                  })()}

                  <Badge
                    variant={sem.totalCredits > plan.maxCreditsPerSemester ? "outstanding" : "outline"}
                    className={
                      sem.totalCredits > plan.maxCreditsPerSemester
                        ? "font-code text-xs font-semibold px-2.5 py-0.5"
                        : "font-code text-xs font-medium bg-white text-zinc-700 px-2.5 py-0.5"
                    }
                  >
                    {sem.totalCredits} / {plan.maxCreditsPerSemester} cr
                  </Badge>
                </div>
              </CardHeader>

              {sem.courses.length === 0 ? (
                <CardContent className="px-5 py-4 text-xs text-zinc-500">
                  No courses assigned in {sem.term}.
                </CardContent>
              ) : (
                <div className="divide-y divide-zinc-100 bg-white">
                  {sem.courses.map((c) => {
                    const infoKey = `${sem.term}-${c.courseCode}`;
                    const isInfoOpen = expandedInfoKeys.has(infoKey);
                    const isUnverifiedSummer =
                      sem.season === "Summer" &&
                      getSummerOfferingStatus(c.courseCode) === "unverified_summer";

                    return (
                      <article key={c.courseCode} className="px-5 py-3.5 space-y-2.5">
                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-code text-sm font-semibold text-zinc-950 shrink-0">
                                {c.courseCode}
                              </span>
                              <h3 className="text-sm font-medium text-zinc-800 break-words">
                                {c.title}
                              </h3>
                              <Badge variant="outline" className="font-code text-[11px] bg-zinc-50/70">
                                {c.credits} cr
                              </Badge>
                              {c.alreadyEnrolled ? (
                                <Badge variant="progress">Enrolled</Badge>
                              ) : c.locked ? (
                                <Badge variant="locked" className="gap-1">
                                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                                  Locked
                                </Badge>
                              ) : null}
                              {isUnverifiedSummer ? (
                                <Badge variant="partial" className="gap-1">
                                  <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                                  Check Summer Offering
                                </Badge>
                              ) : null}
                              {!c.prerequisitesMet ? (
                                <Badge variant="outstanding">Check Prereqs</Badge>
                              ) : null}
                              <button
                                type="button"
                                aria-expanded={isInfoOpen}
                                aria-label={`Course details for ${c.courseCode}`}
                                onClick={() => toggleCourseInfo(infoKey)}
                                className={`inline-flex size-6 items-center justify-center rounded-full border transition-colors ${
                                  isInfoOpen
                                    ? "border-zinc-300 bg-zinc-100 text-zinc-900"
                                    : "border-transparent text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                                }`}
                              >
                                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>

                            {c.satisfiesRequirements.length > 0 ? (
                              <p className="text-xs text-zinc-500">
                                {c.satisfiesRequirements.slice(0, 2).join(" · ")}
                                {c.satisfiesRequirements.length > 2
                                  ? ` · +${c.satisfiesRequirements.length - 2} more`
                                  : ""}
                              </p>
                            ) : null}
                          </div>

                          {!c.alreadyEnrolled ? (
                            <div className="flex flex-wrap items-center gap-1.5 md:flex-nowrap md:shrink-0">
                              {semesterTerms.length > 1 ? (
                                <div className="flex items-center">
                                  <label
                                    htmlFor={`move-${c.courseCode}`}
                                    className="visually-hidden"
                                  >
                                    Move {c.courseCode} to semester
                                  </label>
                                  <Select
                                    id={`move-${c.courseCode}`}
                                    disabled={busy || !supabaseConfigured}
                                    value={sem.term}
                                    onChange={(e) => handleMoveCourse(c.courseCode, e.target.value)}
                                    className="h-9 min-h-9 w-auto py-1 px-2.5 text-xs leading-snug"
                                  >
                                    {semesterTerms.map((t) => (
                                      <option key={t} value={t}>
                                        {t === sem.term ? `Term: ${t}` : `Move to ${t}`}
                                      </option>
                                    ))}
                                  </Select>
                                </div>
                              ) : null}

                              <Button
                                variant="outline"
                                size="xs"
                                disabled={busy || !supabaseConfigured}
                                onClick={() =>
                                  openCoursePicker({ mode: "replace", term: sem.term, course: c })
                                }
                              >
                                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Replace</span>
                              </Button>

                              <Button
                                variant={c.locked ? "outline-locked" : "outline"}
                                size="xs"
                                disabled={busy || !supabaseConfigured}
                                onClick={() => handleToggleLock(c.courseCode, sem.term, c.locked)}
                                aria-pressed={c.locked}
                              >
                                {c.locked ? (
                                  <>
                                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Unlock</span>
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3.5 w-3.5 text-[#594908]" aria-hidden="true" />
                                    <span>Lock</span>
                                  </>
                                )}
                              </Button>

                              <Button
                                variant="outline-destructive"
                                size="xs"
                                disabled={busy || !supabaseConfigured}
                                onClick={() => handleExcludeCourse(c.courseCode)}
                              >
                                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Exclude</span>
                              </Button>
                            </div>
                          ) : (
                            <Link
                              href="/courses?filter=in_progress"
                              className="text-xs font-medium text-[#6d001f] hover:underline md:shrink-0"
                            >
                              My Courses &rarr;
                            </Link>
                          )}
                        </div>

                        {isInfoOpen ? (
                          <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3 text-xs space-y-2.5">
                            <p className="text-zinc-600">{c.whyRecommended}</p>

                            {isUnverifiedSummer ? (
                              <p className="text-[#7c3e08] font-medium">
                                Summer offering status is unverified for {c.courseCode}. Confirm in
                                Schedule Builder / MyU that a Summer section is scheduled.
                              </p>
                            ) : null}

                            <div className="flex flex-wrap items-center gap-1.5">
                              {c.satisfiesRequirements.map((req) => (
                                <Badge key={req} variant="secondary">
                                  {req}
                                </Badge>
                              ))}
                              <OfferingBadge
                                pattern={c.offeringPattern}
                                confidence={c.offeringConfidence}
                              />
                            </div>

                            <div className="grid gap-2 sm:grid-cols-2 border-t border-zinc-200/60 pt-2">
                              <div>
                                <span className="font-semibold text-zinc-900">Prerequisites: </span>
                                <span className="text-zinc-600">{c.prerequisites}</span>{" "}
                                <span
                                  className={`ms-1 font-semibold ${
                                    c.prerequisitesMet ? "text-[#354e1d]" : "text-[#872429]"
                                  }`}
                                >
                                  ({c.prerequisitesMet ? "Met prior" : "Check order"})
                                </span>
                              </div>
                              <div>
                                <span className="font-semibold text-zinc-900">GopherGrades: </span>
                                {c.gradeStats ? (
                                  <span className="text-zinc-600">
                                    Mode{" "}
                                    <strong className="font-code text-zinc-950">
                                      {c.gradeStats.most_common_grade ?? "—"}
                                    </strong>{" "}
                                    &middot; A/A-:{" "}
                                    <strong className="font-code text-zinc-950">
                                      {c.gradeStats.a_rate != null
                                        ? `${Math.round(c.gradeStats.a_rate * 100)}%`
                                        : "—"}
                                    </strong>{" "}
                                    &middot; Avg GPA{" "}
                                    <strong className="font-code text-zinc-950">
                                      {c.gradeStats.avg_gpa?.toFixed(2) ?? "—"}
                                    </strong>{" "}
                                    (n={c.gradeStats.total_students})
                                  </span>
                                ) : (
                                  <span className="text-zinc-500">No grade data available.</span>
                                )}
                              </div>
                            </div>
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              )}

              <CardFooter className="border-t border-zinc-200/80 bg-zinc-50/40 p-0">
                <button
                  type="button"
                  disabled={busy || !supabaseConfigured}
                  onClick={() => openCoursePicker({ mode: "add", term: sem.term })}
                  className="my-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100/80 hover:text-zinc-950 disabled:pointer-events-none disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Course to {sem.term}</span>
                </button>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      {/* Unified Add / Replace Course Modal */}
      <Dialog
        dialogRef={pickerDialogRef}
        className="w-full"
        style={{ maxInlineSize: "min(54rem, calc(100dvw - 2rem))" }}
        aria-labelledby="course-picker-title"
        onCancel={(e) => {
          e.preventDefault();
          setCoursePicker(null);
        }}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        {coursePicker ? (
          <div className="flex flex-col max-h-[calc(100dvh-4rem)]">
            <DialogHeader className="flex flex-row items-start justify-between gap-4 shrink-0">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-code text-xs font-semibold uppercase tracking-wider text-[#6d001f]">
                    {coursePicker.mode === "replace" ? "Replace Course" : "Add Course"}
                  </p>
                  {coursePicker.mode === "add" ? (
                    <div className="flex items-center gap-1.5">
                      <label htmlFor="picker-term-select" className="text-xs text-zinc-500">
                        in
                      </label>
                      <Select
                        id="picker-term-select"
                        value={coursePicker.term}
                        onChange={(e) => {
                          setPickerOptions([]);
                          setPickerLoading(true);
                          setCoursePicker({ mode: "add", term: e.target.value });
                        }}
                        className="h-8 min-h-8 w-auto py-0.5 px-2.5 text-xs"
                      >
                        {semesterTerms.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : (
                    <span className="text-xs text-zinc-500">&middot; {coursePicker.term}</span>
                  )}
                </div>

                <h1
                  id="course-picker-title"
                  className="font-editorial text-xl font-semibold text-zinc-950"
                >
                  {coursePicker.mode === "replace"
                    ? `Replace ${coursePicker.course.courseCode} — ${coursePicker.course.title} (${coursePicker.course.credits} cr)`
                    : `Add a course to ${coursePicker.term}`}
                </h1>

                {coursePicker.mode === "replace" &&
                coursePicker.course.satisfiesRequirements.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-xs text-zinc-500">Covers:</span>
                    {coursePicker.course.satisfiesRequirements.map((req) => (
                      <Badge key={req} variant="secondary">
                        {req}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>

              <Button
                variant="outline"
                size="icon"
                aria-label="Close course picker"
                onClick={() => setCoursePicker(null)}
                className="shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DialogHeader>

            <div className="border-b border-zinc-200 bg-white px-6 py-3.5 space-y-3 shrink-0">
              <search>
                <form
                  onSubmit={(e) => e.preventDefault()}
                  className="relative flex items-center"
                >
                  <label htmlFor="course-picker-search" className="visually-hidden">
                    Search courses by code, title, description, or requirement
                  </label>
                  <Search
                    className="pointer-events-none absolute start-3 h-4 w-4 text-zinc-400"
                    aria-hidden="true"
                  />
                  <Input
                    ref={pickerSearchInputRef}
                    id="course-picker-search"
                    type="search"
                    disabled={pickerLoading}
                    readOnly={pickerLoading}
                    value={pickerQuery}
                    onChange={(e) => {
                      if (!pickerLoading) setPickerQuery(e.target.value);
                    }}
                    placeholder={
                      pickerLoading
                        ? "Loading courses..."
                        : "Search by code, title, description, or requirement..."
                    }
                    className="ps-9 disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:text-zinc-400"
                  />
                </form>
              </search>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList role="group" aria-label="Filter course options">
                  {(coursePicker.mode === "replace"
                    ? ([
                        [
                          "exact",
                          `Full Match (${pickerLoading ? "…" : pickerOptions.filter((o) => o.matchLevel === "exact_fit").length})`,
                        ],
                        ["all", `All Credit-Eligible (${pickerLoading ? "…" : pickerOptions.length})`],
                        [
                          "ready",
                          `Ready in ${coursePicker.term} (${
                            pickerLoading
                              ? "…"
                              : pickerOptions.filter(
                                  (o) => o.offeredInTargetSeason && o.prerequisitesMetForTerm,
                                ).length
                          })`,
                        ],
                      ] as const)
                    : ([
                        ["all", `All Courses (${pickerLoading ? "…" : pickerOptions.length})`],
                        [
                          "exact",
                          `Helps Open Requirements (${pickerLoading ? "…" : pickerOptions.filter((o) => o.matchLevel === "exact_fit").length})`,
                        ],
                        [
                          "ready",
                          `Ready in ${coursePicker.term} (${
                            pickerLoading
                              ? "…"
                              : pickerOptions.filter(
                                  (o) => o.offeredInTargetSeason && o.prerequisitesMetForTerm,
                                ).length
                          })`,
                        ],
                      ] as const)
                  ).map(([val, label]) => (
                    <TabsTrigger
                      key={val}
                      active={pickerFilter === val}
                      aria-pressed={pickerFilter === val}
                      disabled={pickerLoading}
                      onClick={() => setPickerFilter(val)}
                    >
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>
                <span className="text-xs text-zinc-500">
                  {pickerLoading ? (
                    <span className="inline-flex items-center gap-1.5 text-zinc-600">
                      <Loader2 className="h-3.5 w-3.5 animate-spin gp-spin text-[#6d001f]" aria-hidden="true" />
                      Loading options...
                    </span>
                  ) : (
                    <>
                      <strong className="font-code text-zinc-900">
                        {filteredPickerOptions.length}
                      </strong>{" "}
                      shown
                    </>
                  )}
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3 bg-zinc-50/50">
              {pickerLoading ? (
                <Card>
                  <CardContent
                    role="status"
                    aria-live="polite"
                    className="flex flex-col items-center justify-center gap-3 p-10 text-center"
                  >
                    <Loader2
                      className="h-6 w-6 animate-spin gp-spin text-[#6d001f]"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-zinc-950">
                        {coursePicker.mode === "replace"
                          ? `Finding replacement courses for ${coursePicker.course.courseCode}...`
                          : `Fetching eligible courses for ${coursePicker.term}...`}
                      </p>
                      <p className="text-xs text-zinc-500">
                        Checking degree requirements, prerequisites, and term availability.
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ) : filteredPickerOptions.length === 0 ? (
                <Card>
                  <CardContent className="p-6 text-center space-y-1.5">
                    <p className="text-sm font-medium text-zinc-950">
                      No matching courses found for your current search or filter.
                    </p>
                    <p className="text-xs text-zinc-500">
                      {coursePicker.mode === "replace" && pickerOptions.length === 0
                        ? `${coursePicker.course.courseCode} may be a single-course mandatory requirement.`
                        : coursePicker.mode === "replace" && pickerFilter === "exact"
                          ? "No exact full-match swaps exist for this slot. Switch to All Credit-Eligible to inspect partial alternatives."
                          : "Try clearing the search bar or switching filter tabs."}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                filteredPickerOptions.map((opt) => (
                  <Card key={opt.courseCode}>
                    <CardContent className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-code text-sm font-semibold text-zinc-950">
                              {opt.courseCode}
                            </span>
                            <h2 className="text-sm font-medium text-zinc-900">{opt.title}</h2>
                            <Badge variant="outline" className="font-code bg-zinc-50">
                              {opt.credits} cr
                            </Badge>
                            {opt.matchLevel === "exact_fit" ? (
                              <Badge variant="complete">
                                {coursePicker.mode === "replace"
                                  ? "Full Match"
                                  : "Covers Open Requirement"}
                              </Badge>
                            ) : (
                              <Badge variant="progress">Degree Credit</Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <OfferingBadge
                              pattern={opt.offeringPattern}
                              confidence={opt.offeringConfidence}
                            />
                            <Badge variant={opt.prerequisitesMetForTerm ? "complete" : "partial"}>
                              {opt.prerequisitesMetForTerm
                                ? `Prereqs Met (${coursePicker.term})`
                                : `Missing prereq: ${opt.missingPrerequisites.map((g) => g.join(" or ")).join(", ")}`}
                            </Badge>
                            {opt.summerOfferingStatus === "unverified_summer" ? (
                              <Badge variant="partial">
                                Summer offering unverified — check MyU
                              </Badge>
                            ) : !opt.offeredInTargetSeason ? (
                              <Badge variant="partial">
                                Typically {opt.typicalOfferings.join("/")}
                              </Badge>
                            ) : null}
                            {!opt.fitsCreditLimit ? (
                              <Badge variant="outstanding">
                                Exceeds {plan.maxCreditsPerSemester} cr cap
                              </Badge>
                            ) : null}
                          </div>
                        </div>

                        <Button
                          variant="default"
                          size="sm"
                          disabled={busy || !supabaseConfigured}
                          onClick={() => handleConfirmPicker(opt.courseCode)}
                          className="shrink-0"
                        >
                          {coursePicker.mode === "replace" ? (
                            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {coursePicker.mode === "replace"
                              ? `Select ${opt.courseCode}`
                              : `Add ${opt.courseCode}`}
                          </span>
                        </Button>
                      </div>

                      {opt.satisfiesRequirements.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {opt.satisfiesRequirements.map((req) => (
                            <Badge key={req} variant="secondary">
                              {req}
                            </Badge>
                          ))}
                        </div>
                      ) : null}

                      {opt.advisoryNotes.length > 0 ? (
                        <Alert variant="warning" className="px-3 py-2 text-xs">
                          <AlertDescription>{opt.advisoryNotes.join(" · ")}</AlertDescription>
                        </Alert>
                      ) : null}

                      <p className="text-xs text-zinc-600 leading-relaxed">{opt.description}</p>

                      <div className="grid gap-2 sm:grid-cols-2 rounded-md border border-zinc-200/70 bg-zinc-50/70 p-2.5 text-xs">
                        <div>
                          <span className="font-semibold text-zinc-900">Prerequisites: </span>
                          <span className="text-zinc-600">{opt.prerequisites}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-zinc-900">GopherGrades: </span>
                          {opt.gradeStats ? (
                            <span className="font-code text-zinc-900">
                              Avg GPA {opt.gradeStats.avg_gpa ?? "—"} &middot;{" "}
                              {opt.gradeStats.a_rate != null
                                ? `${Math.round(opt.gradeStats.a_rate * 100)}% A/A-`
                                : "A-rate —"}{" "}
                              &middot; Mode {opt.gradeStats.most_common_grade ?? "—"} (n=
                              {opt.gradeStats.total_students})
                            </span>
                          ) : (
                            <span className="text-zinc-500">No GopherGrades data</span>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>

            <DialogFooter className="shrink-0">
              <Button variant="outline" onClick={() => setCoursePicker(null)}>
                Close
              </Button>
            </DialogFooter>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
