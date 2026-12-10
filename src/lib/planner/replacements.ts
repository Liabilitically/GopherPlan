import {
  arePrerequisitesMet,
  doesCourseMatchPrereqCode,
  expandCourseCodeVariants,
  extractCourseLevel,
  getAllCatalogCourses,
  getApprovedRequirementTagsForCourse,
  getCatalogCourse,
  getCourseBaseCode,
  getSummerOfferingStatus,
  LIB_ED_TAG_TO_META,
  normalizeCourseCode,
  type CatalogCourse,
  type GradeStats,
  type OfferingConfidence,
} from "@/lib/catalog";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";
import { DEFAULT_PROGRAM_CODE, parseProgramSelectionKey } from "@/data/cse-majors";
import {
  getApprovedRequirementTagsForProgram,
  getCombinedRequirementTagsForPrograms,
  getCseProgramSpec,
  isCoursePartOfProgramMajor,
  type CseProgramSpec,
} from "@/data/cse-program-specs";
import {
  evaluateDegreeProgress,
  type DegreeEvaluationResult,
  type StudentCourseInput,
} from "@/lib/degree-engine/evaluator";
import {
  type GeneratedGraduationPlan,
  type PlannedSemester,
  parseTermOrdinal,
} from "@/lib/planner/solver";

export interface ReplacementCandidateOption {
  courseCode: string;
  title: string;
  description: string;
  credits: number;
  gradeStats: GradeStats | null;
  typicalOfferings: string[];
  offeringPattern: string;
  offeringConfidence: OfferingConfidence;
  summerOfferingStatus?: "verified_summer" | "unverified_summer";
  prerequisites: string;
  prerequisitesMetForTerm: boolean;
  missingPrerequisites: string[][];
  offeredInTargetSeason: boolean;
  fitsCreditLimit: boolean;
  satisfiesRequirements: string[];
  matchLevel: "exact_fit" | "counts_for_credit";
  earnsDegreeCredit: boolean;
  advisoryNotes: string[];
  careerTags: string[];
  currentlyInPlanTerm?: string | null;
  sortScore: number;
}

const NON_STANDARD_EXCLUDE = new Set([
  "EE 3940",
  "EE 4940",
  "EE 5940",
  "EE 4970",
  "EE 4930",
  "EE 3041",
  "EE 4043W",
  "EE 5041",
  "EE 5980",
  "EE 5990",
]);

const LIBED_TAG_TO_AREA_ID: Record<string, string> = {
  "libed-bio": "le-bio",
  "libed-phys": "le-phys",
  "libed-hist": "le-hist",
  "libed-soc": "le-soc",
  "libed-ah": "le-arts",
  "libed-lit": "le-lit",
  "libed-math": "le-math",
  "libed-rpj": "le-rpj",
  "libed-env": "le-env",
  "libed-gp": "le-gp",
  "libed-ts": "le-ts",
  "libed-cle": "le-cle",
};

function buildNonEnrolledCourseInputs(
  semesters: PlannedSemester[],
  skip?: { term: string; courseCode: string },
): StudentCourseInput[] {
  const out: StudentCourseInput[] = [];
  for (const sem of semesters) {
    for (const c of sem.courses) {
      if (c.alreadyEnrolled) continue;
      if (skip && sem.term === skip.term && c.courseCode === skip.courseCode) {
        continue;
      }
      out.push({
        course_code: c.courseCode,
        title: c.title,
        credits: c.credits,
        grade: null,
        term: sem.term,
        status: "planned",
        credit_source: "institutional",
        applied_requirements: c.satisfiesRequirements,
      });
    }
  }
  return out;
}

function getTargetLibEdTagIds(
  targetCode: string,
  targetRequirements: string[],
): Set<string> {
  const ids = new Set<string>();
  const cat = getCatalogCourse(targetCode);
  for (const rawTag of cat?.lib_ed_tags ?? []) {
    if (typeof rawTag !== "string") continue;
    const lower = rawTag.toLowerCase();
    for (const meta of LIB_ED_TAG_TO_META) {
      if (lower.includes(meta.match)) ids.add(meta.id);
    }
  }
  for (const req of targetRequirements) {
    const lower = req.toLowerCase();
    for (const meta of LIB_ED_TAG_TO_META) {
      if (lower.includes(meta.match) || lower.includes(meta.label.toLowerCase())) {
        ids.add(meta.id);
      }
    }
  }
  return ids;
}

function isPureLibEdOrGeneralWi(
  code: string,
  tags: Array<{ id: string }>,
  programSpecs: Array<{ programCode: string; cseSpec?: CseProgramSpec; subplanId: string | null }>,
  eeSpec: ReturnType<typeof getDegreeProgramSpec>,
): boolean {
  for (const t of tags) {
    if (!t.id.startsWith("libed-") && t.id !== "writing-intensive") {
      return false;
    }
  }
  for (const p of programSpecs) {
    if (p.programCode === DEFAULT_PROGRAM_CODE) {
      if (
        eeSpec.technicalElectives.coreEePrefixes.some((pref) => code.startsWith(pref)) ||
        eeSpec.technicalElectives.additionalElectives.approvedWildcardPrefixes.some((pref) =>
          code.startsWith(pref),
        ) ||
        eeSpec.writingIntensive.firstYearWritingCourses.includes(code) ||
        eeSpec.writingIntensive.upperDivMajorWiOptions.includes(code)
      ) {
        return false;
      }
    } else if (p.cseSpec && isCoursePartOfProgramMajor(code, p.cseSpec, p.subplanId)) {
      return false;
    }
  }
  return true;
}

function checkImprovesSingleEval(
  candOut: DegreeEvaluationResult["outstandingSummary"],
  candEval: DegreeEvaluationResult,
  baseOut: DegreeEvaluationResult["outstandingSummary"],
  baseEval: DegreeEvaluationResult,
): boolean {
  return (
    candEval.majorCredits.earned + candEval.majorCredits.inProgress >
      baseEval.majorCredits.earned + baseEval.majorCredits.inProgress ||
    candOut.remainingCoreEeCreditsNeeded < baseOut.remainingCoreEeCreditsNeeded ||
    candOut.remainingTechElectiveCreditsNeeded < baseOut.remainingTechElectiveCreditsNeeded ||
    candOut.remainingLabCoursesNeeded < baseOut.remainingLabCoursesNeeded ||
    candOut.remainingBreadthAreasNeeded < baseOut.remainingBreadthAreasNeeded ||
    (baseOut.needsDepthCourse && !candOut.needsDepthCourse) ||
    candOut.missingRequiredCourses.length < baseOut.missingRequiredCourses.length ||
    candOut.missingAdmissionGroups.length < baseOut.missingAdmissionGroups.length ||
    candOut.missingFoundationalGroups.length < baseOut.missingFoundationalGroups.length ||
    (baseOut.missingFirstYearExperience && !candOut.missingFirstYearExperience) ||
    (baseOut.missingFirstYearWriting && !candOut.missingFirstYearWriting) ||
    candOut.remainingTotalWiCount < baseOut.remainingTotalWiCount ||
    candOut.remainingUpperDivWiCount < baseOut.remainingUpperDivWiCount ||
    (baseOut.missingUpperDivMajorWi && !candOut.missingUpperDivMajorWi) ||
    candOut.remainingMajorCreditsNeeded < baseOut.remainingMajorCreditsNeeded ||
    candOut.missingLibEdAreas.length < baseOut.missingLibEdAreas.length ||
    (candEval.totalDegreeCredits.earned + candEval.totalDegreeCredits.inProgress >
      baseEval.totalDegreeCredits.earned + baseEval.totalDegreeCredits.inProgress &&
      baseOut.remainingTotalDegreeCreditsNeeded > 0)
  );
}

function collectEvalDeficitNotes(
  candOut: DegreeEvaluationResult["outstandingSummary"],
  beforeOut: DegreeEvaluationResult["outstandingSummary"],
  missingReqBefore: Set<string>,
  missingAdmBefore: Set<string>,
  missingFndBefore: Set<string>,
  missingLibEdBefore: Set<string>,
  prefix?: string,
): string[] {
  const tag = prefix ? `[${prefix}] ` : "";
  const notes: string[] = [];
  if (candOut.missingRequiredCourses.some((r) => !missingReqBefore.has(r))) {
    notes.push(
      `${tag}Leaves required course missing: ${candOut.missingRequiredCourses.filter((r) => !missingReqBefore.has(r)).join(", ")}`,
    );
  }
  if (candOut.missingAdmissionGroups.some((g) => !missingAdmBefore.has(g.id))) {
    notes.push(
      `${tag}Leaves admission group open: ${candOut.missingAdmissionGroups.filter((g) => !missingAdmBefore.has(g.id)).map((g) => g.label).join(", ")}`,
    );
  }
  if (candOut.missingFoundationalGroups.some((g) => !missingFndBefore.has(g.id))) {
    notes.push(
      `${tag}Leaves foundational requirement open: ${candOut.missingFoundationalGroups.filter((g) => !missingFndBefore.has(g.id)).map((g) => g.label).join(", ")}`,
    );
  }
  if (candOut.remainingLabCoursesNeeded > beforeOut.remainingLabCoursesNeeded) {
    notes.push(`${tag}Does not satisfy an open EE Laboratory requirement slot`);
  }
  if (candOut.remainingCoreEeCreditsNeeded > beforeOut.remainingCoreEeCreditsNeeded) {
    notes.push(
      `${tag}Leaves ${candOut.remainingCoreEeCreditsNeeded - beforeOut.remainingCoreEeCreditsNeeded} cr of Core 4xxx/5xxx EE open`,
    );
  }
  if (candOut.remainingTechElectiveCreditsNeeded > beforeOut.remainingTechElectiveCreditsNeeded) {
    notes.push(
      `${tag}Leaves ${candOut.remainingTechElectiveCreditsNeeded - beforeOut.remainingTechElectiveCreditsNeeded} cr of Technical Electives open`,
    );
  }
  if (
    candOut.remainingBreadthAreasNeeded > beforeOut.remainingBreadthAreasNeeded ||
    (!beforeOut.needsDepthCourse && candOut.needsDepthCourse)
  ) {
    notes.push(`${tag}Does not preserve full EE Breadth & Depth coverage`);
  }
  if (!beforeOut.missingUpperDivMajorWi && candOut.missingUpperDivMajorWi) {
    notes.push(`${tag}Does not satisfy Upper-Division Writing Intensive in Major`);
  }
  const lostLibEd = candOut.missingLibEdAreas.filter((a) => !missingLibEdBefore.has(a.id));
  if (lostLibEd.length > 0) {
    notes.push(`${tag}Leaves LibEd open: ${lostLibEd.map((a) => a.name).join(", ")}`);
  }
  if (candOut.remainingMajorCreditsNeeded > beforeOut.remainingMajorCreditsNeeded) {
    notes.push(
      `${tag}Reduces major credits applied by ${candOut.remainingMajorCreditsNeeded - beforeOut.remainingMajorCreditsNeeded} cr`,
    );
  }
  return notes;
}

/**
 * Computes all catalog courses that can legitimately replace `targetCourseCode`
 * inside `targetTerm` while granting valid degree/major/LibEd credit across single or double majors.
 */
function collectCatalogOptionsSync(
  evaluateCandidate: (cand: CatalogCourse) => ReplacementCandidateOption | null,
): ReplacementCandidateOption[] {
  const results: ReplacementCandidateOption[] = [];
  for (const cand of getAllCatalogCourses()) {
    const opt = evaluateCandidate(cand);
    if (opt) results.push(opt);
  }
  results.sort(
    (a, b) => b.sortScore - a.sortScore || a.courseCode.localeCompare(b.courseCode),
  );
  return results;
}

function yieldToMainThread(ms = 0): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function collectCatalogOptionsAsync(
  buildEvaluator: () => ((cand: CatalogCourse) => ReplacementCandidateOption | null) | null,
  isCancelled?: () => boolean,
): Promise<ReplacementCandidateOption[]> {
  // Yield an initial paint frame so UI spinner animates smoothly before scanning catalog
  await yieldToMainThread(16);
  if (isCancelled?.()) return [];

  const evaluateCandidate = buildEvaluator();
  if (!evaluateCandidate || isCancelled?.()) return [];

  const allCourses = getAllCatalogCourses();
  const results: ReplacementCandidateOption[] = [];
  const SLICE_BUDGET_MS = 28;
  let sliceStart = Date.now();

  for (let i = 0; i < allCourses.length; i++) {
    if (isCancelled?.()) return [];
    const opt = evaluateCandidate(allCourses[i]);
    if (opt) results.push(opt);

    if ((i + 1) % 50 === 0 && i + 1 < allCourses.length) {
      if (Date.now() - sliceStart >= SLICE_BUDGET_MS) {
        await yieldToMainThread(0);
        sliceStart = Date.now();
      }
    }
  }

  if (isCancelled?.()) return [];
  results.sort(
    (a, b) => b.sortScore - a.sortScore || a.courseCode.localeCompare(b.courseCode),
  );
  return results;
}

function buildReplacementCandidateEvaluator({
  targetCourseCode,
  targetTerm,
  plan,
  existingCourses,
  careerInterests = [],
  studentIsTransfer,
}: {
  targetCourseCode: string;
  targetTerm: string;
  plan: GeneratedGraduationPlan;
  existingCourses: StudentCourseInput[];
  careerInterests?: string[];
  studentIsTransfer?: boolean;
}): ((cand: CatalogCourse) => ReplacementCandidateOption | null) | null {
  const targetNorm = normalizeCourseCode(targetCourseCode);
  const spec = getDegreeProgramSpec(plan.catalogYear);
  const { programCode, subplanId } = parseProgramSelectionKey(plan.programCode);
  const resolvedSubplan = plan.subplanId ?? subplanId;

  const parsedSec = plan.secondaryProgramCode
    ? parseProgramSelectionKey(plan.secondaryProgramCode)
    : null;
  const secondaryProgramCode =
    parsedSec && parsedSec.programCode !== programCode ? parsedSec.programCode : null;
  const resolvedSecondarySubplan = secondaryProgramCode
    ? plan.secondarySubplanId !== undefined
      ? plan.secondarySubplanId
      : parsedSec?.subplanId ?? null
    : null;

  const activePrograms = secondaryProgramCode
    ? [
        { programCode, subplanId: resolvedSubplan },
        { programCode: secondaryProgramCode, subplanId: resolvedSecondarySubplan },
      ]
    : [{ programCode, subplanId: resolvedSubplan }];

  const programSpecsMeta = activePrograms.map((p) => ({
    programCode: p.programCode,
    subplanId: p.subplanId ?? null,
    cseSpec: p.programCode !== DEFAULT_PROGRAM_CODE ? getCseProgramSpec(p.programCode) : undefined,
  }));

  const targetSemIndex = plan.semesters.findIndex((s) => s.term === targetTerm);
  if (targetSemIndex < 0) return null;

  const targetSem = plan.semesters[targetSemIndex];
  const targetItem = targetSem.courses.find((c) => c.courseCode === targetNorm);
  const targetCredits = targetItem?.credits ?? getCatalogCourse(targetNorm)?.credits_min ?? 3;
  const remainingTermCreditsWithoutTarget = Math.max(0, targetSem.totalCredits - targetCredits);
  const targetLibEdTagIds = getTargetLibEdTagIds(
    targetNorm,
    targetItem?.satisfiesRequirements ?? [],
  );

  const equivPartner = new Map<string, string>();
  for (const [a, b] of spec.technicalElectives.equivalentCoursePairs) {
    equivPartner.set(a, b);
    equivPartner.set(b, a);
  }

  const occupiedCodes = new Set<string>();
  const priorCompletedBeforeTarget = new Set<string>();
  const targetOrd = parseTermOrdinal(targetTerm)?.order ?? 0;

  for (const c of existingCourses) {
    if (c.status === "needs_review") continue;
    const norm = normalizeCourseCode(c.course_code);
    occupiedCodes.add(norm);
    const partner = equivPartner.get(norm);
    if (partner) occupiedCodes.add(partner);

    const cOrd = c.term ? parseTermOrdinal(c.term)?.order ?? 0 : 0;
    if (c.status === "completed" || cOrd < targetOrd) {
      priorCompletedBeforeTarget.add(norm);
    }
  }

  for (let i = 0; i < plan.semesters.length; i++) {
    const sem = plan.semesters[i];
    for (const c of sem.courses) {
      if (sem.term === targetTerm && c.courseCode === targetNorm) continue;
      occupiedCodes.add(c.courseCode);
      const partner = equivPartner.get(c.courseCode);
      if (partner) occupiedCodes.add(partner);
      if (i < targetSemIndex) {
        priorCompletedBeforeTarget.add(c.courseCode);
      }
    }
  }

  const currentTermOtherSet = new Set(
    targetSem.courses.filter((c) => c.courseCode !== targetNorm).map((c) => c.courseCode),
  );

  const withTargetCombined: StudentCourseInput[] = [
    ...existingCourses,
    ...buildNonEnrolledCourseInputs(plan.semesters),
  ];
  const replaceCombinedIdx = withTargetCombined.findIndex(
    (c, idx) =>
      idx >= existingCourses.length &&
      c.term === targetTerm &&
      normalizeCourseCode(c.course_code) === targetNorm,
  );
  const withoutTargetCombined: StudentCourseInput[] = [
    ...existingCourses,
    ...buildNonEnrolledCourseInputs(plan.semesters, { term: targetTerm, courseCode: targetNorm }),
  ];

  const evalBefore1 = evaluateDegreeProgress(withTargetCombined, plan.catalogYear, {
    studentIsTransfer,
    programCode,
    subplanId: resolvedSubplan,
  });
  const evalWithout1 = evaluateDegreeProgress(withoutTargetCombined, plan.catalogYear, {
    studentIsTransfer,
    programCode,
    subplanId: resolvedSubplan,
  });
  const beforeOut1 = evalBefore1.outstandingSummary;
  const withoutOut1 = evalWithout1.outstandingSummary;
  const missingLibEdIdsBefore1 = new Set(beforeOut1.missingLibEdAreas.map((a) => a.id));
  const missingLibEdIdsWithout1 = new Set(withoutOut1.missingLibEdAreas.map((a) => a.id));
  const missingReqBefore1 = new Set(beforeOut1.missingRequiredCourses);
  const missingAdmBefore1 = new Set(beforeOut1.missingAdmissionGroups.map((g) => g.id));
  const missingFndBefore1 = new Set(beforeOut1.missingFoundationalGroups.map((g) => g.id));

  const evalBefore2 = secondaryProgramCode
    ? evaluateDegreeProgress(withTargetCombined, plan.catalogYear, {
        studentIsTransfer,
        programCode: secondaryProgramCode,
        subplanId: resolvedSecondarySubplan,
      })
    : null;
  const evalWithout2 = secondaryProgramCode
    ? evaluateDegreeProgress(withoutTargetCombined, plan.catalogYear, {
        studentIsTransfer,
        programCode: secondaryProgramCode,
        subplanId: resolvedSecondarySubplan,
      })
    : null;
  const beforeOut2 = evalBefore2?.outstandingSummary ?? null;
  const withoutOut2 = evalWithout2?.outstandingSummary ?? null;
  const missingLibEdIdsBefore2 = new Set(beforeOut2?.missingLibEdAreas.map((a) => a.id) ?? []);
  const missingLibEdIdsWithout2 = new Set(withoutOut2?.missingLibEdAreas.map((a) => a.id) ?? []);
  const missingReqBefore2 = new Set(beforeOut2?.missingRequiredCourses ?? []);
  const missingAdmBefore2 = new Set(beforeOut2?.missingAdmissionGroups.map((g) => g.id) ?? []);
  const missingFndBefore2 = new Set(beforeOut2?.missingFoundationalGroups.map((g) => g.id) ?? []);

  // Precompute major deficit baseline notes if a pure-LibEd course replaces a major slot
  const pureLibEdBaselineNotes = [
    ...collectEvalDeficitNotes(
      { ...withoutOut1, missingLibEdAreas: [] },
      beforeOut1,
      missingReqBefore1,
      missingAdmBefore1,
      missingFndBefore1,
      missingLibEdIdsBefore1,
      secondaryProgramCode ? evalBefore1.programName : undefined,
    ),
    ...(evalBefore2 && withoutOut2 && beforeOut2
      ? collectEvalDeficitNotes(
          { ...withoutOut2, missingLibEdAreas: [] },
          beforeOut2,
          missingReqBefore2,
          missingAdmBefore2,
          missingFndBefore2,
          missingLibEdIdsBefore2,
          evalBefore2.programName,
        )
      : []),
  ];

  // Downstream prerequisite protection
  const basePriorCompleted = new Set<string>();
  for (const c of existingCourses) {
    if (c.status === "needs_review") continue;
    const norm = normalizeCourseCode(c.course_code);
    const cOrd = c.term ? parseTermOrdinal(c.term)?.order ?? 0 : 0;
    if (c.status === "completed" || cOrd < targetOrd) {
      basePriorCompleted.add(norm);
    }
  }
  const requiredByDownstream: Array<{
    dependentCode: string;
    clauseAnyOf: string[];
  }> = [];

  for (let semIdx = targetSemIndex; semIdx < plan.semesters.length; semIdx++) {
    const depSem = plan.semesters[semIdx];
    const priorExcludingTarget = new Set<string>(basePriorCompleted);
    for (let k = 0; k < semIdx; k++) {
      for (const pc of plan.semesters[k].courses) {
        if (plan.semesters[k].term === targetTerm && pc.courseCode === targetNorm) continue;
        priorExcludingTarget.add(pc.courseCode);
      }
    }
    const currentExcludingTarget = new Set<string>(
      depSem.courses
        .filter((pc) => !(depSem.term === targetTerm && pc.courseCode === targetNorm))
        .map((pc) => pc.courseCode),
    );
    const expPriorExcl = expandCourseCodeVariants(priorExcludingTarget);
    const expCurrentExcl = expandCourseCodeVariants(currentExcludingTarget);

    for (const depCourse of depSem.courses) {
      if (depCourse.isPlaceholder) continue;
      if (semIdx === targetSemIndex && depCourse.courseCode === targetNorm) continue;
      const depCat = getCatalogCourse(depCourse.courseCode);
      if (!depCat || depCat.prerequisites_ast.length === 0) continue;

      for (const clause of depCat.prerequisites_ast) {
        if (semIdx === targetSemIndex && !clause.allowConcurrent) continue;
        const targetMatchesClause = clause.anyOf.some((req) =>
          doesCourseMatchPrereqCode(targetNorm, req),
        );
        if (!targetMatchesClause) continue;

        const alreadyCoveredWithoutTarget = clause.anyOf.some((req) => {
          const rNorm = normalizeCourseCode(req);
          const rBase = getCourseBaseCode(rNorm);
          if (expPriorExcl.has(rNorm) || expPriorExcl.has(rBase)) return true;
          if (clause.allowConcurrent && (expCurrentExcl.has(rNorm) || expCurrentExcl.has(rBase))) {
            return true;
          }
          return false;
        });

        if (!alreadyCoveredWithoutTarget) {
          requiredByDownstream.push({
            dependentCode: depCourse.courseCode,
            clauseAnyOf: clause.anyOf,
          });
        }
      }
    }
  }

  const targetSeason = targetSem.season;

  return (cand: CatalogCourse): ReplacementCandidateOption | null => {
    if (cand.code === targetNorm) return null;
    if (occupiedCodes.has(cand.code)) return null;
    if (NON_STANDARD_EXCLUDE.has(cand.code)) return null;
    if (cand.description.includes("(Inactive)")) return null;
    const credits = cand.credits_min > 0 ? cand.credits_min : 0;
    if (credits <= 0) return null;

    const tags = secondaryProgramCode
      ? getCombinedRequirementTagsForPrograms(cand.code, activePrograms, plan.catalogYear)
      : programCode !== DEFAULT_PROGRAM_CODE
        ? getApprovedRequirementTagsForProgram(cand.code, programCode, plan.catalogYear, resolvedSubplan)
        : getApprovedRequirementTagsForCourse(cand.code, spec);
    if (tags.length === 0) return null;

    const tagLabels = tags.map((t) => t.label);
    const candTagIds = new Set(tags.map((t) => t.id));
    const candAreaIds = new Set(
      tags.map((t) => LIBED_TAG_TO_AREA_ID[t.id]).filter((id): id is string => Boolean(id)),
    );
    const matchesTargetCle =
      targetLibEdTagIds.has("libed-cle") && candTagIds.has("libed-cle");

    let earnsDegreeCredit = false;
    const advisoryNotes: string[] = [];
    let closedLibEdCount = 0;

    if (isPureLibEdOrGeneralWi(cand.code, tags, programSpecsMeta, spec)) {
      const lvl = extractCourseLevel(cand.code);
      const isWi = cand.is_writing_intensive || /W$|V$/.test(cand.code);
      const isUpperWi = isWi && lvl >= 3000;

      const improvesLibEd1 =
        beforeOut1.missingLibEdAreas.length < withoutOut1.missingLibEdAreas.length &&
        withoutOut1.missingLibEdAreas.some((a) => candAreaIds.has(a.id));
      const improvesAnyLibEd1 = withoutOut1.missingLibEdAreas.some((a) => candAreaIds.has(a.id));
      const improvesLibEd2 = Boolean(
        withoutOut2 && withoutOut2.missingLibEdAreas.some((a) => candAreaIds.has(a.id)),
      );
      const improvesWi1 =
        (isWi && withoutOut1.remainingTotalWiCount > 0) ||
        (isUpperWi && withoutOut1.remainingUpperDivWiCount > 0);
      const improvesWi2 = Boolean(
        withoutOut2 &&
          ((isWi && withoutOut2.remainingTotalWiCount > 0) ||
            (isUpperWi && withoutOut2.remainingUpperDivWiCount > 0)),
      );
      const improvesTotal1 = withoutOut1.remainingTotalDegreeCreditsNeeded > 0;
      const improvesTotal2 = Boolean(
        withoutOut2 && withoutOut2.remainingTotalDegreeCreditsNeeded > 0,
      );

      earnsDegreeCredit =
        improvesLibEd1 ||
        improvesAnyLibEd1 ||
        improvesLibEd2 ||
        matchesTargetCle ||
        improvesWi1 ||
        improvesWi2 ||
        improvesTotal1 ||
        improvesTotal2;

      if (!earnsDegreeCredit) return null;

      advisoryNotes.push(...pureLibEdBaselineNotes);
      const lostLibEd1 = withoutOut1.missingLibEdAreas.filter(
        (a) => !missingLibEdIdsBefore1.has(a.id) && !candAreaIds.has(a.id),
      );
      if (lostLibEd1.length > 0) {
        const tag = secondaryProgramCode ? `[${evalBefore1.programName}] ` : "";
        advisoryNotes.push(`${tag}Leaves LibEd open: ${lostLibEd1.map((a) => a.name).join(", ")}`);
      }
      if (evalBefore2 && withoutOut2) {
        const lostLibEd2 = withoutOut2.missingLibEdAreas.filter(
          (a) => !missingLibEdIdsBefore2.has(a.id) && !candAreaIds.has(a.id),
        );
        if (lostLibEd2.length > 0) {
          advisoryNotes.push(
            `[${evalBefore2.programName}] Leaves LibEd open: ${lostLibEd2.map((a) => a.name).join(", ")}`,
          );
        }
      }
      if (targetLibEdTagIds.has("libed-cle") && !candTagIds.has("libed-cle")) {
        advisoryNotes.push("Leaves LibEd open: Designated Theme: Civic Life and Ethics");
      }

      const closedSet = new Set<string>();
      for (const id of missingLibEdIdsWithout1) {
        if (candAreaIds.has(id)) closedSet.add(id);
      }
      for (const id of missingLibEdIdsWithout2) {
        if (candAreaIds.has(id)) closedSet.add(id);
      }
      if (matchesTargetCle) closedSet.add("le-cle");
      closedLibEdCount = closedSet.size;
    } else {
      const candEntry: StudentCourseInput = {
        course_code: cand.code,
        title: cand.title,
        credits,
        grade: null,
        term: targetTerm,
        status: "planned",
        credit_source: "institutional",
        applied_requirements: tagLabels,
      };
      const nextCombined =
        replaceCombinedIdx >= 0
          ? withTargetCombined.map((item, idx) => (idx === replaceCombinedIdx ? candEntry : item))
          : [...withoutTargetCombined, candEntry];

      const evalWithCand1 = evaluateDegreeProgress(nextCombined, plan.catalogYear, {
        studentIsTransfer,
        programCode,
        subplanId: resolvedSubplan,
      });
      const candOut1 = evalWithCand1.outstandingSummary;
      const improves1 = checkImprovesSingleEval(candOut1, evalWithCand1, withoutOut1, evalWithout1);

      let improves2 = false;
      let evalWithCand2: DegreeEvaluationResult | null = null;
      if (secondaryProgramCode && evalWithout2 && withoutOut2) {
        evalWithCand2 = evaluateDegreeProgress(nextCombined, plan.catalogYear, {
          studentIsTransfer,
          programCode: secondaryProgramCode,
          subplanId: resolvedSecondarySubplan,
        });
        improves2 = checkImprovesSingleEval(
          evalWithCand2.outstandingSummary,
          evalWithCand2,
          withoutOut2,
          evalWithout2,
        );
      }

      earnsDegreeCredit = improves1 || improves2 || matchesTargetCle;
      if (!earnsDegreeCredit) return null;

      advisoryNotes.push(
        ...collectEvalDeficitNotes(
          candOut1,
          beforeOut1,
          missingReqBefore1,
          missingAdmBefore1,
          missingFndBefore1,
          missingLibEdIdsBefore1,
          secondaryProgramCode ? evalBefore1.programName : undefined,
        ),
      );
      if (evalBefore2 && evalWithCand2 && beforeOut2) {
        advisoryNotes.push(
          ...collectEvalDeficitNotes(
            evalWithCand2.outstandingSummary,
            beforeOut2,
            missingReqBefore2,
            missingAdmBefore2,
            missingFndBefore2,
            missingLibEdIdsBefore2,
            evalBefore2.programName,
          ),
        );
      }
      if (targetLibEdTagIds.has("libed-cle") && !candTagIds.has("libed-cle")) {
        advisoryNotes.push("Leaves LibEd open: Designated Theme: Civic Life and Ethics");
      }

      const closedSet = new Set<string>();
      for (const id of missingLibEdIdsWithout1) {
        if (!candOut1.missingLibEdAreas.some((a) => a.id === id)) closedSet.add(id);
      }
      if (evalWithCand2) {
        for (const id of missingLibEdIdsWithout2) {
          if (!evalWithCand2.outstandingSummary.missingLibEdAreas.some((a) => a.id === id)) {
            closedSet.add(id);
          }
        }
      }
      if (matchesTargetCle) closedSet.add("le-cle");
      closedLibEdCount = closedSet.size;
    }

    if (requiredByDownstream.length > 0) {
      const brokenDependents = Array.from(
        new Set(
          requiredByDownstream
            .filter(
              (dep) =>
                !dep.clauseAnyOf.some((req) => doesCourseMatchPrereqCode(cand.code, req)),
            )
            .map((dep) => dep.dependentCode),
        ),
      );
      if (brokenDependents.length > 0) {
        advisoryNotes.push(
          `Does not satisfy prerequisite required by ${brokenDependents.join(", ")} (requires ${targetNorm})`,
        );
      }
    }

    const matchLevel: ReplacementCandidateOption["matchLevel"] =
      advisoryNotes.length === 0 ? "exact_fit" : "counts_for_credit";

    const prereqCheck = arePrerequisitesMet(
      cand.code,
      priorCompletedBeforeTarget,
      currentTermOtherSet,
    );
    const summerOfferingStatus =
      targetSeason === "Summer" ? getSummerOfferingStatus(cand.code) : undefined;
    const offeredInTargetSeason =
      targetSeason === "Summer"
        ? summerOfferingStatus === "verified_summer"
        : cand.offering_confidence === "unverified" ||
          cand.typical_offerings.length === 0 ||
          cand.typical_offerings.includes(targetSeason);
    const fitsCreditLimit =
      remainingTermCreditsWithoutTarget + credits <= plan.maxCreditsPerSemester;

    const careerHit = cand.career_tags.filter((t) => careerInterests.includes(t)).length;
    const gpaScore = cand.grade_stats?.avg_gpa ? cand.grade_stats.avg_gpa * 5 : 0;
    const undergradBonus = extractCourseLevel(cand.code) < 5000 ? 15 : 0;
    const sortScore =
      (matchLevel === "exact_fit" ? 1000 : 0) +
      (offeredInTargetSeason ? 250 : 0) +
      (prereqCheck.met ? 200 : 0) +
      (fitsCreditLimit ? 150 : 0) +
      closedLibEdCount * 40 +
      careerHit * 20 +
      undergradBonus +
      gpaScore;

    return {
      courseCode: cand.code,
      title: cand.title,
      description: cand.description,
      credits,
      gradeStats: cand.grade_stats,
      typicalOfferings: cand.typical_offerings,
      offeringPattern: cand.typical_offerings_label ?? "Unverified",
      offeringConfidence: cand.offering_confidence,
      summerOfferingStatus,
      prerequisites: cand.prerequisites_raw?.trim() ? cand.prerequisites_raw : "None listed",
      prerequisitesMetForTerm: prereqCheck.met,
      missingPrerequisites: [...prereqCheck.missingStrict, ...prereqCheck.missingConcurrent],
      offeredInTargetSeason,
      fitsCreditLimit,
      satisfiesRequirements: tagLabels,
      matchLevel,
      earnsDegreeCredit,
      advisoryNotes: Array.from(new Set(advisoryNotes)),
      careerTags: cand.career_tags,
      sortScore,
    };
  };
}

/**
 * Computes all catalog courses that can legitimately replace `targetCourseCode`
 * inside `targetTerm` while granting valid degree/major/LibEd credit across single or double majors.
 */
export function getEligibleReplacementOptions(params: {
  targetCourseCode: string;
  targetTerm: string;
  plan: GeneratedGraduationPlan;
  existingCourses: StudentCourseInput[];
  careerInterests?: string[];
  studentIsTransfer?: boolean;
}): ReplacementCandidateOption[] {
  const evaluator = buildReplacementCandidateEvaluator(params);
  if (!evaluator) return [];
  return collectCatalogOptionsSync(evaluator);
}

/**
 * Chunked async variant of `getEligibleReplacementOptions` so client modals yield frames
 * smoothly for spinner animation while evaluating the full 3,293-course catalog.
 */
export async function getEligibleReplacementOptionsAsync(
  params: {
    targetCourseCode: string;
    targetTerm: string;
    plan: GeneratedGraduationPlan;
    existingCourses: StudentCourseInput[];
    careerInterests?: string[];
    studentIsTransfer?: boolean;
  },
  isCancelled?: () => boolean,
): Promise<ReplacementCandidateOption[]> {
  return collectCatalogOptionsAsync(
    () => buildReplacementCandidateEvaluator(params),
    isCancelled,
  );
}

function buildAddableCandidateEvaluator({
  targetTerm,
  plan,
  existingCourses,
  careerInterests = [],
  studentIsTransfer,
}: {
  targetTerm: string;
  plan: GeneratedGraduationPlan;
  existingCourses: StudentCourseInput[];
  careerInterests?: string[];
  studentIsTransfer?: boolean;
}): (cand: CatalogCourse) => ReplacementCandidateOption | null {
  const spec = getDegreeProgramSpec(plan.catalogYear);
  const { programCode, subplanId } = parseProgramSelectionKey(plan.programCode);
  const resolvedSubplan = plan.subplanId ?? subplanId;

  const parsedSec = plan.secondaryProgramCode
    ? parseProgramSelectionKey(plan.secondaryProgramCode)
    : null;
  const secondaryProgramCode =
    parsedSec && parsedSec.programCode !== programCode ? parsedSec.programCode : null;
  const resolvedSecondarySubplan = secondaryProgramCode
    ? plan.secondarySubplanId !== undefined
      ? plan.secondarySubplanId
      : parsedSec?.subplanId ?? null
    : null;

  const activePrograms = secondaryProgramCode
    ? [
        { programCode, subplanId: resolvedSubplan },
        { programCode: secondaryProgramCode, subplanId: resolvedSecondarySubplan },
      ]
    : [{ programCode, subplanId: resolvedSubplan }];

  const programSpecsMeta = activePrograms.map((p) => ({
    programCode: p.programCode,
    subplanId: p.subplanId ?? null,
    cseSpec: p.programCode !== DEFAULT_PROGRAM_CODE ? getCseProgramSpec(p.programCode) : undefined,
  }));

  const targetSemIndex = plan.semesters.findIndex((s) => s.term === targetTerm);
  const targetOrd = parseTermOrdinal(targetTerm)?.order ?? 0;
  const targetSeason: "Fall" | "Spring" | "Summer" =
    parseTermOrdinal(targetTerm)?.season ?? "Fall";

  const targetSem = targetSemIndex >= 0 ? plan.semesters[targetSemIndex] : null;
  const currentTermCredits = targetSem?.totalCredits ?? 0;

  const existingUsed = new Set<string>();
  const priorCompletedBeforeTarget = new Set<string>();

  for (const c of existingCourses) {
    if (c.status === "needs_review") continue;
    const norm = normalizeCourseCode(c.course_code);
    existingUsed.add(norm);
    const cOrd = c.term ? parseTermOrdinal(c.term)?.order ?? 0 : 0;
    if (c.status === "completed" || (cOrd > 0 && cOrd < targetOrd)) {
      priorCompletedBeforeTarget.add(norm);
    }
  }

  const plannedLocationByCode = new Map<string, string>();
  const currentTermSet = new Set<string>();
  for (const sem of plan.semesters) {
    const semOrd = parseTermOrdinal(sem.term)?.order ?? 0;
    for (const c of sem.courses) {
      plannedLocationByCode.set(c.courseCode, sem.term);
      if (sem.term === targetTerm) {
        currentTermSet.add(c.courseCode);
      } else if (semOrd > 0 && semOrd < targetOrd) {
        priorCompletedBeforeTarget.add(c.courseCode);
      }
    }
  }

  const baseCombined: StudentCourseInput[] = [
    ...existingCourses,
    ...buildNonEnrolledCourseInputs(plan.semesters),
  ];
  const baseEval1 = evaluateDegreeProgress(baseCombined, plan.catalogYear, {
    studentIsTransfer,
    programCode,
    subplanId: resolvedSubplan,
  });
  const baseOut1 = baseEval1.outstandingSummary;

  const baseEval2 = secondaryProgramCode
    ? evaluateDegreeProgress(baseCombined, plan.catalogYear, {
        studentIsTransfer,
        programCode: secondaryProgramCode,
        subplanId: resolvedSecondarySubplan,
      })
    : null;
  const baseOut2 = baseEval2?.outstandingSummary ?? null;

  return (cand: CatalogCourse): ReplacementCandidateOption | null => {
    if (existingUsed.has(cand.code)) return null;
    if (currentTermSet.has(cand.code)) return null;
    if (NON_STANDARD_EXCLUDE.has(cand.code)) return null;
    if (cand.description.includes("(Inactive)")) return null;
    const credits = cand.credits_min > 0 ? cand.credits_min : 0;
    if (credits <= 0) return null;

    const tags = secondaryProgramCode
      ? getCombinedRequirementTagsForPrograms(cand.code, activePrograms, plan.catalogYear)
      : programCode !== DEFAULT_PROGRAM_CODE
        ? getApprovedRequirementTagsForProgram(cand.code, programCode, plan.catalogYear, resolvedSubplan)
        : getApprovedRequirementTagsForCourse(cand.code, spec);
    const tagLabels = tags.length > 0 ? tags.map((t) => t.label) : ["General Elective Credit"];

    let helpsOpenRequirement =
      baseOut1.remainingTotalDegreeCreditsNeeded > 0 ||
      Boolean(baseOut2 && baseOut2.remainingTotalDegreeCreditsNeeded > 0);

    if (tags.length > 0) {
      if (isPureLibEdOrGeneralWi(cand.code, tags, programSpecsMeta, spec)) {
        const candAreaIds = new Set(
          tags.map((t) => LIBED_TAG_TO_AREA_ID[t.id]).filter((id): id is string => Boolean(id)),
        );
        const lvl = extractCourseLevel(cand.code);
        const isWi = cand.is_writing_intensive || /W$|V$/.test(cand.code);
        const isUpperWi = isWi && lvl >= 3000;

        helpsOpenRequirement =
          baseOut1.missingLibEdAreas.some((a) => candAreaIds.has(a.id)) ||
          (isWi && baseOut1.remainingTotalWiCount > 0) ||
          (isUpperWi && baseOut1.remainingUpperDivWiCount > 0) ||
          baseOut1.remainingTotalDegreeCreditsNeeded > 0 ||
          Boolean(
            baseOut2 &&
              (baseOut2.missingLibEdAreas.some((a) => candAreaIds.has(a.id)) ||
                (isWi && baseOut2.remainingTotalWiCount > 0) ||
                (isUpperWi && baseOut2.remainingUpperDivWiCount > 0) ||
                baseOut2.remainingTotalDegreeCreditsNeeded > 0),
          );
      } else {
        const nextCourses: StudentCourseInput[] = [
          ...baseCombined,
          {
            course_code: cand.code,
            title: cand.title,
            credits,
            grade: null,
            term: targetTerm,
            status: "planned",
            credit_source: "institutional",
            applied_requirements: tagLabels,
          },
        ];
        const evalWithCand1 = evaluateDegreeProgress(nextCourses, plan.catalogYear, {
          studentIsTransfer,
          programCode,
          subplanId: resolvedSubplan,
        });
        const improves1 = checkImprovesSingleEval(
          evalWithCand1.outstandingSummary,
          evalWithCand1,
          baseOut1,
          baseEval1,
        );
        let improves2 = false;
        if (secondaryProgramCode && baseEval2 && baseOut2) {
          const evalWithCand2 = evaluateDegreeProgress(nextCourses, plan.catalogYear, {
            studentIsTransfer,
            programCode: secondaryProgramCode,
            subplanId: resolvedSecondarySubplan,
          });
          improves2 = checkImprovesSingleEval(
            evalWithCand2.outstandingSummary,
            evalWithCand2,
            baseOut2,
            baseEval2,
          );
        }
        helpsOpenRequirement = improves1 || improves2;
      }
    }

    const prereqCheck = arePrerequisitesMet(
      cand.code,
      priorCompletedBeforeTarget,
      currentTermSet,
    );
    const summerOfferingStatus =
      targetSeason === "Summer" ? getSummerOfferingStatus(cand.code) : undefined;
    const offeredInTargetSeason =
      targetSeason === "Summer"
        ? summerOfferingStatus === "verified_summer"
        : cand.offering_confidence === "unverified" ||
          cand.typical_offerings.length === 0 ||
          cand.typical_offerings.includes(targetSeason);
    const fitsCreditLimit = currentTermCredits + credits <= plan.maxCreditsPerSemester;

    const currentlyInPlanTerm = plannedLocationByCode.get(cand.code) ?? null;
    const advisoryNotes: string[] = [];
    if (currentlyInPlanTerm) {
      advisoryNotes.push(
        `Currently scheduled in ${currentlyInPlanTerm} — adding here moves it to ${targetTerm}`,
      );
    }
    if (targetSeason === "Summer" && summerOfferingStatus === "unverified_summer") {
      advisoryNotes.push("Summer offering unverified — check Schedule Builder / MyU");
    }

    const careerHit = cand.career_tags.filter((t) => careerInterests.includes(t)).length;
    const gpaScore = cand.grade_stats?.avg_gpa ? cand.grade_stats.avg_gpa * 5 : 0;
    const undergradBonus = extractCourseLevel(cand.code) < 5000 ? 15 : 0;
    const sortScore =
      (helpsOpenRequirement ? 900 : 0) +
      (offeredInTargetSeason ? 250 : 0) +
      (prereqCheck.met ? 200 : 0) +
      (fitsCreditLimit ? 150 : 0) +
      (currentlyInPlanTerm ? -80 : 0) +
      careerHit * 20 +
      undergradBonus +
      gpaScore;

    return {
      courseCode: cand.code,
      title: cand.title,
      description: cand.description,
      credits,
      gradeStats: cand.grade_stats,
      typicalOfferings: cand.typical_offerings,
      offeringPattern: cand.typical_offerings_label ?? "Unverified",
      offeringConfidence: cand.offering_confidence,
      summerOfferingStatus,
      prerequisites: cand.prerequisites_raw?.trim() ? cand.prerequisites_raw : "None listed",
      prerequisitesMetForTerm: prereqCheck.met,
      missingPrerequisites: [...prereqCheck.missingStrict, ...prereqCheck.missingConcurrent],
      offeredInTargetSeason,
      fitsCreditLimit,
      satisfiesRequirements: tagLabels,
      matchLevel: helpsOpenRequirement ? "exact_fit" : "counts_for_credit",
      earnsDegreeCredit: true,
      advisoryNotes,
      careerTags: cand.career_tags,
      currentlyInPlanTerm,
      sortScore,
    };
  };
}

/**
 * Computes all catalog courses that a user can manually add to `targetTerm`
 * (including Fall, Spring, or Summer), showing requirement fit across single or double majors.
 */
export function getAddableCourseOptions(params: {
  targetTerm: string;
  plan: GeneratedGraduationPlan;
  existingCourses: StudentCourseInput[];
  careerInterests?: string[];
  studentIsTransfer?: boolean;
}): ReplacementCandidateOption[] {
  return collectCatalogOptionsSync(buildAddableCandidateEvaluator(params));
}

/**
 * Chunked async variant of `getAddableCourseOptions` so UI spinners remain animated.
 */
export async function getAddableCourseOptionsAsync(
  params: {
    targetTerm: string;
    plan: GeneratedGraduationPlan;
    existingCourses: StudentCourseInput[];
    careerInterests?: string[];
    studentIsTransfer?: boolean;
  },
  isCancelled?: () => boolean,
): Promise<ReplacementCandidateOption[]> {
  return collectCatalogOptionsAsync(
    () => buildAddableCandidateEvaluator(params),
    isCancelled,
  );
}
