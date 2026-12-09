import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { extractPdfPages } from "@/lib/apas/pdf-extractor";
import { parseApasPages } from "@/lib/apas/parser";
import { evaluateDegreeProgress } from "@/lib/degree-engine/evaluator";
import { generateGraduationPlan } from "@/lib/planner/solver";
import { ensureProgramRecordId } from "@/lib/student/program-db";
import { normalizeCourseCode } from "@/lib/catalog";
import type { ParsedApasAudit, ParsedCourseRecord } from "@/lib/apas/schema";
import {
  DEFAULT_PROGRAM_CODE,
  detectProgramCodeFromApasHeader,
  formatDualProgramSelectionKey,
  formatProgramSelectionKey,
  getCseMajorSummary,
} from "@/data/cse-majors";

const MAX_PDF_BYTES = 15 * 1024 * 1024;

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured. Add credentials to .env.local." },
      { status: 503 },
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No PDF file provided." }, { status: 400 });
  }
  if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
    return NextResponse.json({ error: "Only PDF files are accepted." }, { status: 400 });
  }
  if (file.size === 0 || file.size > MAX_PDF_BYTES) {
    return NextResponse.json(
      { error: "PDF file must be between 1 byte and 15 MB." },
      { status: 400 },
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const fileHash = crypto
    .createHash("sha256")
    .update(new Uint8Array(arrayBuffer))
    .digest("hex");

  let extracted;
  try {
    extracted = await extractPdfPages(arrayBuffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read PDF.";
    return NextResponse.json(
      {
        error: `Could not read this PDF (${message}). Export a fresh APAS PDF from MyU and try again.`,
      },
      { status: 422 },
    );
  }

  const audit = parseApasPages(extracted.pages);

  if (extracted.isScannedOrUnreadable) {
    return NextResponse.json(
      {
        error:
          "This PDF appears to be a scanned image or lacks readable text. Export a printer-friendly text PDF from MyU APAS ('Open All Sections' -> Print -> Save as PDF).",
        audit,
      },
      { status: 422 },
    );
  }

  const { data: profile } = await supabase
    .from("student_profiles")
    .select("*, degree_programs(program_code)")
    .eq("user_id", user.id)
    .maybeSingle();

  const resolvedCatalogYear =
    audit.catalog_year ?? profile?.catalog_year ?? "Fall 2025";
  const resolvedGradTerm =
    audit.expected_grad_term ?? profile?.expected_grad_term ?? "Spring 2029";

  const rawSlot = formData.get("programSlot");
  const requestedSlot =
    rawSlot === "secondary" || rawSlot === "primary" ? rawSlot : null;

  const joined = (
    profile as {
      degree_programs?: { program_code?: string } | Array<{ program_code?: string }> | null;
    } | null
  )?.degree_programs;
  const profileProgramKey = Array.isArray(joined)
    ? joined[0]?.program_code
    : joined?.program_code;

  const detectedCode = detectProgramCodeFromApasHeader(
    audit.student_program,
    extracted.pages[0]?.text,
  );
  const chosenProfileKey =
    profileProgramKey ?? detectedCode ?? DEFAULT_PROGRAM_CODE;
  const {
    universityId,
    programId: profileProgramId,
    programCode,
    subplanId,
    secondaryProgramCode,
    secondarySubplanId,
  } = await ensureProgramRecordId(chosenProfileKey, resolvedCatalogYear, supabase);
  const resolvedProfileProgramId = profileProgramId ?? profile?.program_id ?? null;

  const resolvedSlot: "primary" | "secondary" =
    secondaryProgramCode &&
    (requestedSlot === "secondary" ||
      (requestedSlot !== "primary" && detectedCode === secondaryProgramCode))
      ? "secondary"
      : "primary";

  const slotCode =
    resolvedSlot === "secondary" && secondaryProgramCode
      ? secondaryProgramCode
      : programCode;
  const slotSubplan =
    resolvedSlot === "secondary" && secondaryProgramCode
      ? secondarySubplanId
      : subplanId;
  const slotKey = formatProgramSelectionKey(slotCode, slotSubplan);
  const { programId: slotProgramId } =
    slotKey === formatDualProgramSelectionKey(programCode, subplanId, secondaryProgramCode, secondarySubplanId)
      ? { programId: resolvedProfileProgramId }
      : await ensureProgramRecordId(slotKey, resolvedCatalogYear, supabase);

  if (detectedCode && detectedCode !== slotCode) {
    const slotMajor = getCseMajorSummary(slotCode);
    const detectedMajor = getCseMajorSummary(detectedCode);
    audit.warnings = [
      ...audit.warnings,
      {
        code: "slot_program_mismatch",
        severity: "warning",
        message: `Header looked like ${detectedMajor.displayName}, while this upload was saved to your ${slotMajor.displayName} slot.`,
      },
    ];
  }

  await supabase.from("student_profiles").upsert(
    {
      user_id: user.id,
      email: user.email ?? null,
      ...(universityId ? { university_id: universityId } : {}),
      ...(resolvedProfileProgramId ? { program_id: resolvedProfileProgramId } : {}),
      catalog_year: resolvedCatalogYear,
      expected_grad_term: resolvedGradTerm,
      onboarding_completed: true,
    },
    { onConflict: "user_id" },
  );

  // Fetch prior APAS reports before inserting so we can merge the other slot in double-major mode
  const { data: priorReports } = secondaryProgramCode
    ? await supabase
        .from("apas_reports")
        .select("id, parsed_program, parsed_audit_json, uploaded_at")
        .eq("user_id", user.id)
        .order("uploaded_at", { ascending: false })
        .limit(20)
    : { data: null };

  const reportStatus =
    audit.flagged_courses.length > 0 || !audit.consistency.credits_match
      ? "needs_review"
      : "parsed";

  const { data: reportRow, error: repErr } = await supabase
    .from("apas_reports")
    .insert({
      user_id: user.id,
      program_id: slotProgramId ?? resolvedProfileProgramId,
      file_name: file.name,
      file_hash: fileHash,
      parsed_program: audit.student_program,
      parsed_catalog_year: audit.catalog_year,
      expected_grad_term: audit.expected_grad_term,
      total_credits_earned: audit.total_credits_completed,
      total_credits_in_progress: audit.total_credits_in_progress,
      total_credits_required: audit.total_credits_required,
      overall_gpa: audit.overall_gpa,
      technical_gpa: audit.technical_gpa,
      parser_warnings: audit.warnings,
      parsed_audit_json: {
        ...audit,
        program_slot: resolvedSlot,
        target_program_code: slotCode,
      },
      status: reportStatus,
    })
    .select("*")
    .single();

  if (repErr || !reportRow) {
    return NextResponse.json(
      { error: `Failed to save APAS report: ${repErr?.message}` },
      { status: 500 },
    );
  }

  await supabase
    .from("student_courses")
    .delete()
    .eq("user_id", user.id)
    .neq("credit_source", "manual");

  const statusPriority: Record<string, number> = {
    completed: 4,
    in_progress: 3,
    planned: 2,
    needs_review: 1,
  };

  const mergedCourseMap = new Map<string, ParsedCourseRecord>();
  const addParsedBatch = (list: ParsedCourseRecord[]) => {
    for (const c of list) {
      const key = `${normalizeCourseCode(c.course_code)}::${c.term.trim().toUpperCase()}`;
      const existing = mergedCourseMap.get(key);
      if (!existing) {
        mergedCourseMap.set(key, {
          ...c,
          applied_requirements: Array.from(new Set(c.applied_requirements ?? [])),
        });
        continue;
      }
      const combinedReqs = Array.from(
        new Set([...(existing.applied_requirements ?? []), ...(c.applied_requirements ?? [])]),
      );
      const keepIncoming =
        (statusPriority[c.status] ?? 0) > (statusPriority[existing.status] ?? 0);
      mergedCourseMap.set(key, {
        ...(keepIncoming ? c : existing),
        applied_requirements: combinedReqs,
        is_ambiguous: existing.is_ambiguous && c.is_ambiguous,
      });
    }
  };

  addParsedBatch([
    ...audit.completed_courses,
    ...audit.in_progress_courses,
    ...audit.flagged_courses,
  ]);

  if (secondaryProgramCode && Array.isArray(priorReports)) {
    const otherSlot = resolvedSlot === "primary" ? "secondary" : "primary";
    const otherCode = otherSlot === "secondary" ? secondaryProgramCode : programCode;
    type PriorReportRow = {
      id: string;
      parsed_program?: string | null;
      parsed_audit_json?: Partial<ParsedApasAudit> & {
        program_slot?: string;
        target_program_code?: string;
      };
    };
    const priorList = priorReports as PriorReportRow[];
    let otherReport = priorList.find((r) => {
      const aj = r.parsed_audit_json;
      return (
        (aj?.program_slot === otherSlot &&
          (!aj.target_program_code || aj.target_program_code === otherCode)) ||
        (!aj?.program_slot && aj?.target_program_code === otherCode) ||
        (!aj?.program_slot && aj?.program_code === otherCode) ||
        (!aj?.program_slot &&
          detectProgramCodeFromApasHeader(r.parsed_program) === otherCode)
      );
    });
    if (!otherReport && otherSlot === "primary") {
      otherReport = priorList.find(
        (r) => r.parsed_audit_json?.program_slot !== "secondary",
      );
    }
    const otherAudit = otherReport?.parsed_audit_json;
    if (otherAudit) {
      addParsedBatch([
        ...(otherAudit.completed_courses ?? []),
        ...(otherAudit.in_progress_courses ?? []),
        ...(otherAudit.flagged_courses ?? []),
      ]);
    }
  }

  const allParsedCourses = Array.from(mergedCourseMap.values());

  if (allParsedCourses.length > 0) {
    const courseRows = allParsedCourses.map((c) => ({
      user_id: user.id,
      report_id: reportRow.id,
      course_code: c.course_code,
      title: c.title,
      credits: c.credits,
      grade: c.grade,
      term: c.term,
      status: c.status,
      credit_source: c.credit_source,
      applied_requirements: c.applied_requirements,
      source_page: c.source_page,
      supporting_text: c.supporting_text,
      is_ambiguous: c.is_ambiguous,
      ambiguity_reason: c.ambiguity_reason,
      verified_by_user: !c.is_ambiguous,
    }));

    const { error: courseErr } = await supabase.from("student_courses").insert(courseRows);
    if (courseErr) {
      return NextResponse.json(
        { error: `Saved audit header, but failed to store courses: ${courseErr.message}` },
        { status: 500 },
      );
    }
  }

  const { data: savedCourses } = await supabase
    .from("student_courses")
    .select("*")
    .eq("user_id", user.id);

  const courseInputs = (savedCourses ?? []).map((c) => ({
    course_code: c.course_code,
    title: c.title,
    credits: Number(c.credits),
    grade: c.grade,
    term: c.term,
    status: c.status,
    credit_source: c.credit_source,
    applied_requirements: c.applied_requirements ?? [],
  }));

  const evaluation = evaluateDegreeProgress(courseInputs, resolvedCatalogYear, {
    programCode,
    subplanId,
  });
  const secondaryEvaluation = secondaryProgramCode
    ? evaluateDegreeProgress(courseInputs, resolvedCatalogYear, {
        programCode: secondaryProgramCode,
        subplanId: secondarySubplanId,
      })
    : null;
  const plan = generateGraduationPlan(courseInputs, {
    programCode,
    subplanId,
    secondaryProgramCode,
    secondarySubplanId,
    catalogYear: resolvedCatalogYear,
    targetGradTerm: resolvedGradTerm,
    maxCreditsPerSemester: profile?.max_credits_per_semester ?? 16,
    strategy: "balanced",
    careerInterests: profile?.career_interests ?? [],
    favoriteSubjects: profile?.favorite_subjects ?? [],
    dislikedSubjects: profile?.disliked_subjects ?? [],
    excludedCourses: profile?.disliked_courses ?? [],
    lockedAssignments: {},
    generatedAt: new Date().toISOString(),
  });

  await supabase
    .from("graduation_plans")
    .update({ is_active: false })
    .eq("user_id", user.id)
    .eq("is_active", true);

  const { data: savedPlan } = await supabase
    .from("graduation_plans")
    .insert({
      user_id: user.id,
      program_id: resolvedProfileProgramId,
      name: secondaryProgramCode
        ? `${resolvedCatalogYear} Double Major Plan`
        : `${resolvedCatalogYear} Graduation Plan`,
      strategy: plan.strategy,
      target_grad_term: plan.targetGradTerm,
      max_credits_per_semester: plan.maxCreditsPerSemester,
      is_feasible: plan.isFeasible,
      feasibility_notes: plan.feasibilityNotes,
      semesters: plan.semesters,
      locked_assignments: {},
      excluded_courses: profile?.disliked_courses ?? [],
      is_active: true,
    })
    .select("*")
    .single();

  return NextResponse.json({
    report: reportRow,
    programSlot: resolvedSlot,
    audit,
    evaluation,
    secondaryEvaluation,
    plan: savedPlan ?? plan,
  });
}
