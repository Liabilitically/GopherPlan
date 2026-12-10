import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  addCourseToPlan,
  excludeCourseFromPlan,
  generateGraduationPlan,
  recomputePlanWithSemesters,
  replaceCourseInPlan,
  setPlanCoursesLockState,
  type PlannedSemester,
} from "@/lib/planner/solver";
import { normalizeCourseCode } from "@/lib/catalog";
import {
  formatDualProgramSelectionKey,
  parseDualProgramSelectionKey,
} from "@/data/cse-majors";
import { ensureProgramRecordId } from "@/lib/student/program-db";

const SemesterCoursePayloadSchema = z.object({
  courseCode: z.string().trim().min(2).max(32),
  title: z.string().optional(),
  credits: z.number().optional(),
  satisfiesRequirements: z.array(z.string()).optional(),
  whyRecommended: z.string().optional(),
  locked: z.boolean().optional(),
  isPlaceholder: z.boolean().optional(),
  alreadyEnrolled: z.boolean().optional(),
});

const SemesterPayloadSchema = z.object({
  term: z.string().trim().min(4).max(32),
  season: z.enum(["Fall", "Spring", "Summer"]),
  year: z.number().int(),
  courses: z.array(SemesterCoursePayloadSchema),
});

const PlanRequestSchema = z.object({
  mode: z
    .enum(["generate", "exclude", "replace", "add", "custom", "lock_all", "unlock_all"])
    .optional(),
  programCode: z.string().trim().min(4).max(200).optional(),
  subplanId: z.string().trim().max(80).nullable().optional(),
  secondaryProgramCode: z.string().trim().max(80).nullable().optional(),
  secondarySubplanId: z.string().trim().max(80).nullable().optional(),
  strategy: z.enum(["balanced", "gpa", "career"]).optional(),
  targetGradTerm: z.string().trim().min(4).max(32).optional(),
  maxCreditsPerSemester: z.coerce.number().int().min(6).max(24).optional(),
  lockedAssignments: z.record(z.string(), z.string()).optional(),
  excludedCourses: z.array(z.string()).optional(),
  excludeCode: z.string().trim().min(2).max(32).optional(),
  addCode: z.string().trim().min(2).max(32).optional(),
  oldCode: z.string().trim().min(2).max(32).optional(),
  newCode: z.string().trim().min(2).max(32).optional(),
  term: z.string().trim().min(4).max(32).optional(),
  currentSemesters: z.array(SemesterPayloadSchema).optional(),
  save: z.boolean().optional(),
});

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = PlanRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid plan parameters", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const v = parsed.data;
  const [{ data: profile }, { data: courses }, { data: activePlan }] = await Promise.all([
    supabase
      .from("student_profiles")
      .select("*, degree_programs(program_code)")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("student_courses").select("*").eq("user_id", user.id),
    supabase
      .from("graduation_plans")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .maybeSingle(),
  ]);

  const rawJoined = (
    profile as {
      degree_programs?: { program_code?: string } | Array<{ program_code?: string }> | null;
    } | null
  )?.degree_programs;
  const profileProgramKey = Array.isArray(rawJoined)
    ? rawJoined[0]?.program_code
    : rawJoined?.program_code;
  const parsedDual = parseDualProgramSelectionKey(v.programCode ?? profileProgramKey);
  const programCode = parsedDual.programCode;
  const resolvedSubplan = v.subplanId !== undefined ? v.subplanId : parsedDual.subplanId;
  const rawSecCode =
    v.secondaryProgramCode !== undefined
      ? v.secondaryProgramCode
      : parsedDual.secondaryProgramCode;
  const secondaryProgramCode =
    rawSecCode && rawSecCode !== programCode ? rawSecCode : null;
  const resolvedSecondarySubplan = secondaryProgramCode
    ? v.secondarySubplanId !== undefined
      ? v.secondarySubplanId
      : parsedDual.secondarySubplanId
    : null;
  const catalogYear = profile?.catalog_year ?? "Fall 2025";
  const targetGradTerm = v.targetGradTerm ?? profile?.expected_grad_term ?? "Spring 2029";
  const maxCreditsPerSemester =
    v.maxCreditsPerSemester ?? profile?.max_credits_per_semester ?? 16;
  const strategy = "balanced" as const;
  const lockedAssignments =
    v.lockedAssignments ?? (activePlan?.locked_assignments as Record<string, string>) ?? {};
  const excludedCourses = (
    v.excludedCourses ??
    (activePlan?.excluded_courses as string[]) ??
    profile?.disliked_courses ??
    []
  ).map(normalizeCourseCode);

  const courseInputs = (courses ?? []).map((c) => ({
    course_code: c.course_code,
    title: c.title,
    credits: Number(c.credits),
    grade: c.grade,
    term: c.term,
    status: c.status,
    credit_source: c.credit_source,
    applied_requirements: c.applied_requirements ?? [],
  }));

  const prefs = {
    programCode,
    subplanId: resolvedSubplan,
    secondaryProgramCode,
    secondarySubplanId: resolvedSecondarySubplan,
    catalogYear,
    targetGradTerm,
    maxCreditsPerSemester,
    strategy,
    careerInterests: profile?.career_interests ?? [],
    favoriteSubjects: profile?.favorite_subjects ?? [],
    dislikedSubjects: profile?.disliked_subjects ?? [],
    excludedCourses,
    lockedAssignments,
    generatedAt: new Date().toISOString(),
  };

  let generated;
  let resolvedLocked = lockedAssignments;
  let resolvedExcluded = excludedCourses;
  const mode = v.mode ?? "generate";

  if (mode === "exclude" && v.excludeCode) {
    const baseSemesters =
      (v.currentSemesters as PlannedSemester[] | undefined) ??
      (activePlan?.semesters as PlannedSemester[] | undefined) ??
      generateGraduationPlan(courseInputs, prefs).semesters;
    const res = excludeCourseFromPlan(courseInputs, baseSemesters, v.excludeCode, prefs);
    generated = res.plan;
    resolvedLocked = res.lockedAssignments;
    resolvedExcluded = res.excludedCourses;
  } else if (mode === "replace" && v.oldCode && v.newCode && v.term) {
    const baseSemesters =
      (v.currentSemesters as PlannedSemester[] | undefined) ??
      (activePlan?.semesters as PlannedSemester[] | undefined) ??
      generateGraduationPlan(courseInputs, prefs).semesters;
    const res = replaceCourseInPlan(
      courseInputs,
      baseSemesters,
      v.oldCode,
      v.newCode,
      v.term,
      prefs,
    );
    generated = res.plan;
    resolvedLocked = res.lockedAssignments;
    resolvedExcluded = res.excludedCourses;
  } else if (mode === "add" && v.addCode && v.term) {
    const baseSemesters =
      (v.currentSemesters as PlannedSemester[] | undefined) ??
      (activePlan?.semesters as PlannedSemester[] | undefined) ??
      generateGraduationPlan(courseInputs, prefs).semesters;
    const res = addCourseToPlan(
      courseInputs,
      baseSemesters,
      v.addCode,
      v.term,
      prefs,
    );
    generated = res.plan;
    resolvedLocked = res.lockedAssignments;
    resolvedExcluded = res.excludedCourses;
  } else if (mode === "lock_all" || mode === "unlock_all") {
    const baseSemesters =
      (v.currentSemesters as PlannedSemester[] | undefined) ??
      (activePlan?.semesters as PlannedSemester[] | undefined) ??
      generateGraduationPlan(courseInputs, prefs).semesters;
    const res = setPlanCoursesLockState(
      courseInputs,
      baseSemesters,
      mode === "lock_all",
      prefs,
      v.term,
    );
    generated = res.plan;
    resolvedLocked = res.lockedAssignments;
  } else if (mode === "custom") {
    const baseSemesters =
      (v.currentSemesters as PlannedSemester[] | undefined) ??
      (activePlan?.semesters as PlannedSemester[] | undefined) ??
      [];
    generated = recomputePlanWithSemesters(courseInputs, baseSemesters, prefs);
  } else {
    generated = generateGraduationPlan(courseInputs, prefs);
  }

  if (v.save !== false) {
    let resolvedProgramId = profile?.program_id ?? null;
    if (v.programCode || v.secondaryProgramCode !== undefined) {
      const dualKey = formatDualProgramSelectionKey(
        programCode,
        resolvedSubplan,
        secondaryProgramCode,
        resolvedSecondarySubplan,
      );
      const ensured = await ensureProgramRecordId(
        dualKey,
        catalogYear,
        supabase,
      );
      if (ensured.programId) resolvedProgramId = ensured.programId;
    }

    await supabase
      .from("student_profiles")
      .update({
        ...(resolvedProgramId ? { program_id: resolvedProgramId } : {}),
        expected_grad_term: targetGradTerm,
        max_credits_per_semester: maxCreditsPerSemester,
        plan_style: strategy,
        disliked_courses: resolvedExcluded,
      })
      .eq("user_id", user.id);

    await supabase
      .from("graduation_plans")
      .update({ is_active: false })
      .eq("user_id", user.id)
      .eq("is_active", true);

    const { data: saved, error: saveErr } = await supabase
      .from("graduation_plans")
      .insert({
        user_id: user.id,
        program_id: resolvedProgramId,
        name: `${catalogYear} Graduation Plan`,
        strategy,
        target_grad_term: targetGradTerm,
        max_credits_per_semester: maxCreditsPerSemester,
        is_feasible: generated.isFeasible,
        feasibility_notes: generated.feasibilityNotes,
        semesters: generated.semesters,
        locked_assignments: resolvedLocked,
        excluded_courses: resolvedExcluded,
        is_active: true,
      })
      .select("*")
      .single();

    if (saveErr) {
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    return NextResponse.json({
      plan: generated,
      lockedAssignments: resolvedLocked,
      excludedCourses: resolvedExcluded,
      savedRecord: saved,
    });
  }

  return NextResponse.json({
    plan: generated,
    lockedAssignments: resolvedLocked,
    excludedCourses: resolvedExcluded,
  });
}
