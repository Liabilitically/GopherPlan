import {
  arePrerequisitesMet,
  expandCourseCodeVariants,
  extractCourseLevel,
  getAllCatalogCourses,
  getCatalogCourse,
  getCourseBaseCode,
  LIBED_AREA_BY_TAG_ID,
  normalizeCourseCode,
} from "@/lib/catalog";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";
import {
  DEFAULT_PROGRAM_CODE,
  getCseMajorSummary,
  parseProgramSelectionKey,
} from "@/data/cse-majors";
import {
  getActiveGroupsForSubplan,
  getApprovedRequirementTagsForProgram,
  getCombinedRequirementTagsForPrograms,
  getCseProgramSpec,
  type CseRequirementRule,
} from "@/data/cse-program-specs";
import {
  evaluateDegreeProgress,
  type DegreeEvaluationResult,
  type MissingLibEdArea,
  type StudentCourseInput,
} from "@/lib/degree-engine/evaluator";
import {
  collectCseFeasibilityNotes,
  getCourseCredits,
  isOfferedInSeason,
  isResearchOrHonorsSpecial,
  isSummerOnlyCourse,
  pickBestClauseOption,
} from "@/lib/planner/cse-solver";
import {
  generateSemesterSequence,
  type GeneratedGraduationPlan,
  type PlannedCourseItem,
  type PlannedSemester,
  type PlannerPreferences,
} from "@/lib/planner/solver";
import {
  getNextPlanningTerm,
  parseTermOrdinal,
} from "@/lib/planner/terms";

const STUDY_ABROAD_PREFIX_RE =
  /^(MADR|FLOR|TOLE|MONT|SIDN|SENE|DUBN|ROME|LOND|PARI|GLAS|COPEN|VIEN|SANT|AMST|BERL|PRAG|SEOU|SHAN|SYDN|TOKY)\b/;

const LIBED_PREFERRED_PAIRS = [
  "ARTS 1001",
  "GEOG 1403",
  "ECON 1101",
  "HIST 1031",
  "ENGL 1001W",
  "ESCI 1001",
  "BIOL 1009",
  "WRIT 1301",
  "PHIL 1003W",
];

function collectSingleEeFeasibilityNotes(
  postEval: DegreeEvaluationResult,
  labelPrefix: string,
): string[] {
  const notes: string[] = [];
  const out = postEval.outstandingSummary;
  if (out.missingRequiredCourses.length > 0) {
    notes.push(`[${labelPrefix}] Missing required courses: ${out.missingRequiredCourses.join(", ")}.`);
  }
  if (out.missingAdmissionGroups.length > 0) {
    notes.push(
      `[${labelPrefix}] Missing admission requirements: ${out.missingAdmissionGroups.map((g) => g.label).join(", ")}.`,
    );
  }
  if (out.missingFoundationalGroups.length > 0) {
    notes.push(
      `[${labelPrefix}] Missing foundational requirements: ${out.missingFoundationalGroups.map((g) => g.label).join(", ")}.`,
    );
  }
  if (out.missingFirstYearWriting) {
    notes.push(`[${labelPrefix}] Missing First-Year Writing requirement (WRIT 1301 or WRIT 1401).`);
  }
  if (out.missingUpperDivMajorWi) {
    notes.push(`[${labelPrefix}] Missing Upper-Division Writing Intensive course within EE.`);
  }
  if (out.missingLibEdAreas.length > 0) {
    notes.push(
      `[${labelPrefix}] Outstanding Liberal Education area(s): ${out.missingLibEdAreas.map((a) => a.name).join(", ")}.`,
    );
  }
  if (out.remainingLabCoursesNeeded > 0) {
    notes.push(`[${labelPrefix}] Still needs ${out.remainingLabCoursesNeeded} approved EE laboratory course(s).`);
  }
  if (out.remainingCoreEeCreditsNeeded > 0) {
    notes.push(`[${labelPrefix}] Still needs ${out.remainingCoreEeCreditsNeeded} more 4xxx/5xxx Core EE credits.`);
  }
  if (out.remainingTechElectiveCreditsNeeded > 0) {
    notes.push(`[${labelPrefix}] Still needs ${out.remainingTechElectiveCreditsNeeded} more Technical Elective credits.`);
  }
  if (out.remainingBreadthAreasNeeded > 0 || out.needsDepthCourse) {
    notes.push(
      `[${labelPrefix}] Breadth & Depth incomplete: needs ${out.remainingBreadthAreasNeeded} specialty area(s)${out.needsDepthCourse ? " and a 2-course depth area" : ""}.`,
    );
  }
  if (out.remainingMajorCreditsNeeded > 0) {
    notes.push(`[${labelPrefix}] Still needs ${out.remainingMajorCreditsNeeded} major credits.`);
  }
  if (out.remainingTotalDegreeCreditsNeeded > 0) {
    notes.push(`[${labelPrefix}] Still needs ${out.remainingTotalDegreeCreditsNeeded} total degree credits.`);
  }
  return notes;
}

export function collectCombinedFeasibilityNotes(
  postEval1: DegreeEvaluationResult,
  postEval2: DegreeEvaluationResult,
  programCode1: string,
  programCode2: string,
  initialNotes: string[],
): string[] {
  const summary1 = getCseMajorSummary(programCode1);
  const summary2 = getCseMajorSummary(programCode2);
  const cseSpec1 = programCode1 !== DEFAULT_PROGRAM_CODE ? getCseProgramSpec(programCode1) : undefined;
  const cseSpec2 = programCode2 !== DEFAULT_PROGRAM_CODE ? getCseProgramSpec(programCode2) : undefined;

  const notes1 = cseSpec1
    ? collectCseFeasibilityNotes(postEval1, cseSpec1, []).map((n) => `[${summary1.name}] ${n}`)
    : collectSingleEeFeasibilityNotes(postEval1, summary1.name);

  const notes2 = cseSpec2
    ? collectCseFeasibilityNotes(postEval2, cseSpec2, []).map((n) => `[${summary2.name}] ${n}`)
    : collectSingleEeFeasibilityNotes(postEval2, summary2.name);

  return Array.from(new Set([...initialNotes, ...notes1, ...notes2]));
}

/**
 * Computes exact major-only deficit strictly from `outstandingSummary` (never summing OR-branch alternatives).
 */
function computeSummaryMajorDeficit(ev: DegreeEvaluationResult): {
  coreDeficit: number;
  electiveDeficit: number;
  totalDeficit: number;
} {
  const out = ev.outstandingSummary;
  const coreDeficit =
    out.missingRequiredCourses.length * 16 +
    out.missingAdmissionGroups.length * 16 +
    out.missingFoundationalGroups.length * 16 +
    (out.needsSeniorDesign ? 16 : 0) +
    (out.missingFirstYearExperience ? 6 : 0) +
    (out.missingFirstYearWriting ? 8 : 0) +
    (out.missingUpperDivMajorWi ? 10 : 0);

  const electiveDeficit =
    out.remainingLabCoursesNeeded * 12 +
    out.remainingBreadthAreasNeeded * 9 +
    (out.needsDepthCourse ? 9 : 0) +
    out.remainingCoreEeCreditsNeeded * 2.5 +
    out.remainingTechElectiveCreditsNeeded * 2.2 +
    out.remainingMajorCreditsNeeded * 1.8;

  return {
    coreDeficit,
    electiveDeficit,
    totalDeficit: coreDeficit + electiveDeficit,
  };
}

function collectMandatorySingleOptionCodes(
  programCode: string,
  subplanId: string | null,
  catalogYear: string,
): string[] {
  const mandatory: string[] = [];
  if (programCode === DEFAULT_PROGRAM_CODE) {
    const spec = getDegreeProgramSpec(catalogYear);
    for (const grp of [...spec.admissionRequirements, ...spec.foundationalMathScience]) {
      if (grp.paths.length === 1 && grp.paths[0].length === 1) {
        mandatory.push(normalizeCourseCode(grp.paths[0][0]));
      }
    }
    for (const slot of spec.requiredEeCourses.requiredSlots) {
      if (slot.acceptedCodes.length === 1) {
        mandatory.push(normalizeCourseCode(slot.acceptedCodes[0]));
      }
    }
    mandatory.push(normalizeCourseCode(spec.technicalElectives.seniorDesignCourse));
    return Array.from(new Set(mandatory));
  }

  const cseSpec = getCseProgramSpec(programCode);
  if (!cseSpec) return mandatory;
  const groups = getActiveGroupsForSubplan(cseSpec, subplanId);
  const walkRule = (rule: CseRequirementRule) => {
    if (rule.kind === "note") return;
    // Never recurse into OR / choose-one branches (alternative substitutions are NOT mandatory)
    if (rule.logic === "anyOf" || rule.kind === "choose_one" || rule.kind === "pool" || rule.kind === "wildcard_pool") {
      return;
    }
    if (rule.kind === "exact_all") {
      for (const cl of rule.clauses) {
        if (cl.anyOf.length === 1) {
          mandatory.push(normalizeCourseCode(cl.anyOf[0]));
        }
      }
    }
    for (const sr of rule.subRules) walkRule(sr);
  };
  for (const grp of groups) {
    if (grp.category === "tech_electives") continue;
    for (const r of grp.rules) walkRule(r);
  }
  return Array.from(new Set(mandatory));
}

function extractCandidatePoolFromSinglePlan(
  plan: GeneratedGraduationPlan,
  takenSet: Set<string>,
  excludedSet: Set<string>,
): Array<{ code: string; isLibEdOnly: boolean; why: string }> {
  const out: Array<{ code: string; isLibEdOnly: boolean; why: string }> = [];
  const seen = new Set<string>();
  for (const sem of plan.semesters) {
    for (const item of sem.courses) {
      if (item.alreadyEnrolled || item.isPlaceholder) continue;
      const norm = normalizeCourseCode(item.courseCode);
      if (takenSet.has(norm) || excludedSet.has(norm) || seen.has(norm)) continue;
      seen.add(norm);
      const isLibEdOnly =
        item.satisfiesRequirements.length > 0 &&
        item.satisfiesRequirements.every((r) =>
          /diversified core|designated theme|writing intensive|degree elective|general elective/i.test(
            r,
          ),
        );
      out.push({ code: norm, isLibEdOnly, why: item.whyRecommended });
    }
  }
  return out;
}

/**
 * Generates a single unified graduation plan combining two UMN CSE majors cleanly:
 * shared foundational/core/LibEd courses count once toward both degrees, overlapping
 * upper-division electives are prioritized, and all semesters honor prerequisites,
 * seasonal offerings, and credit limits across both degrees.
 */
export function generateDoubleMajorPlan(
  existingCourses: StudentCourseInput[],
  prefs: PlannerPreferences,
  solveSingleMajor: (courses: StudentCourseInput[], singlePrefs: PlannerPreferences) => GeneratedGraduationPlan,
): GeneratedGraduationPlan {
  const { programCode: p1, subplanId: s1Raw } = parseProgramSelectionKey(prefs.programCode);
  const s1 = prefs.subplanId !== undefined ? prefs.subplanId : s1Raw;
  const { programCode: p2, subplanId: s2Raw } = parseProgramSelectionKey(
    prefs.secondaryProgramCode,
  );
  const s2 =
    prefs.secondarySubplanId !== undefined ? prefs.secondarySubplanId : s2Raw;

  const refDate = prefs.referenceDate ?? new Date();
  const excludedSet = new Set(prefs.excludedCourses.map(normalizeCourseCode));
  const nextUpcoming = getNextPlanningTerm(refDate);
  const semesterSlots = prefs.startAfterTerm
    ? generateSemesterSequence(prefs.startAfterTerm, prefs.targetGradTerm, refDate)
    : generateSemesterSequence(null, prefs.targetGradTerm, refDate);

  const eeSpec = getDegreeProgramSpec(prefs.catalogYear);
  const equivPartner = new Map<string, string>();
  for (const [a, b] of eeSpec.technicalElectives.equivalentCoursePairs) {
    equivPartner.set(normalizeCourseCode(a), normalizeCourseCode(b));
    equivPartner.set(normalizeCourseCode(b), normalizeCourseCode(a));
  }

  const evalOpts1 = {
    studentIsTransfer: prefs.studentIsTransfer,
    programCode: p1,
    subplanId: s1,
  };
  const evalOpts2 = {
    studentIsTransfer: prefs.studentIsTransfer,
    programCode: p2,
    subplanId: s2,
  };

  const preEval1 = evaluateDegreeProgress(existingCourses, prefs.catalogYear, evalOpts1);
  const preEval2 = evaluateDegreeProgress(existingCourses, prefs.catalogYear, evalOpts2);

  const summary1 = getCseMajorSummary(p1);
  const summary2 = getCseMajorSummary(p2);

  if (semesterSlots.length === 0) {
    return {
      programCode: p1,
      subplanId: s1,
      secondaryProgramCode: p2,
      secondarySubplanId: s2,
      strategy: prefs.strategy,
      catalogYear: prefs.catalogYear,
      targetGradTerm: prefs.targetGradTerm,
      maxCreditsPerSemester: prefs.maxCreditsPerSemester,
      isFeasible: false,
      feasibilityNotes: [
        `No planning semesters remain between your current planning start (${prefs.startAfterTerm ? `after ${prefs.startAfterTerm}` : nextUpcoming}) and target graduation term (${prefs.targetGradTerm}). Extend your target graduation semester.`,
      ],
      semesters: [],
      totalPlannedCredits: 0,
      prePlanEvaluation: preEval1,
      postPlanEvaluation: preEval1,
      secondaryPostPlanEvaluation: preEval2,
      generatedAt: prefs.generatedAt ?? new Date().toISOString(),
    };
  }

  const slotTermsSet = new Set(semesterSlots.map((s) => s.term));
  const existingPriorCompleted = new Set<string>();
  const enrolledByTerm = new Map<string, Array<{ code: string; cr: number; reqs: string[]; why: string }>>();
  const takenOrPlannedSet = new Set<string>();
  const validPrograms = [
    { programCode: p1, subplanId: s1 },
    { programCode: p2, subplanId: s2 },
  ];

  for (const c of existingCourses) {
    if (c.status === "needs_review") continue;
    const norm = normalizeCourseCode(c.course_code);
    takenOrPlannedSet.add(norm);
    const parsed = c.term ? parseTermOrdinal(c.term) : null;
    const canonicalTerm = parsed ? `${parsed.season} ${parsed.year}` : null;
    if (c.status !== "completed" && canonicalTerm && slotTermsSet.has(canonicalTerm)) {
      if (!enrolledByTerm.has(canonicalTerm)) enrolledByTerm.set(canonicalTerm, []);
      const tags = getCombinedRequirementTagsForPrograms(norm, validPrograms, prefs.catalogYear).map(
        (t) => t.label,
      );
      enrolledByTerm.get(canonicalTerm)!.push({
        code: norm,
        cr: Number(c.credits) > 0 ? Number(c.credits) : getCourseCredits(norm),
        reqs:
          tags.length > 0
            ? tags
            : c.applied_requirements && c.applied_requirements.length > 0
              ? c.applied_requirements
              : ["Program Coursework"],
        why:
          c.status === "in_progress"
            ? "Registered / in progress from your APAS report."
            : "Included from your planned course list.",
      });
    } else {
      existingPriorCompleted.add(norm);
    }
  }

  const plannedPool = new Map<string, { why: string; locked: boolean; isPlaceholder?: boolean }>();
  const virtualCourses: StudentCourseInput[] = [...existingCourses];
  const virtualSet = new Set<string>(takenOrPlannedSet);
  const virtualVariantSet = () => expandCourseCodeVariants(virtualSet);

  const hasEquivalentInVirtual = (code: string): boolean => {
    const partner = equivPartner.get(code);
    return Boolean(partner && virtualSet.has(partner));
  };

  const addToPool = (
    rawCode: string,
    why: string,
    locked: boolean,
    isPlaceholder = false,
  ) => {
    const code = normalizeCourseCode(rawCode);
    if (!code || virtualSet.has(code)) return false;
    if (!locked && (excludedSet.has(code) || hasEquivalentInVirtual(code))) return false;
    const cat = getCatalogCourse(code);
    const cr = isPlaceholder ? 3 : getCourseCredits(code);
    const tags = getCombinedRequirementTagsForPrograms(code, validPrograms, prefs.catalogYear).map(
      (t) => t.label,
    );
    plannedPool.set(code, { why, locked, isPlaceholder });
    virtualSet.add(code);
    virtualCourses.push({
      course_code: code,
      title: cat?.title ?? code,
      credits: cr,
      grade: null,
      term: "Planned",
      status: "planned",
      credit_source: "institutional",
      applied_requirements: tags.length > 0 ? tags : ["Degree Elective"],
    });
    return true;
  };

  // Seed locked courses first
  const lockedTermByCode = new Map<string, string>();
  for (const [rawCode, term] of Object.entries(prefs.lockedAssignments)) {
    const norm = normalizeCourseCode(rawCode);
    if (!slotTermsSet.has(term) || takenOrPlannedSet.has(norm)) continue;
    lockedTermByCode.set(norm, term);
    addToPool(norm, `Locked to ${term} by student.`, true, norm.startsWith("LIBED "));
  }

  // Round 1: Add strictly mandatory single-option core/required courses from BOTH majors
  const mandatory1 = collectMandatorySingleOptionCodes(p1, s1, prefs.catalogYear);
  const mandatory2 = collectMandatorySingleOptionCodes(p2, s2, prefs.catalogYear);
  for (const code of mandatory1) {
    if (
      !virtualVariantSet().has(code) &&
      !virtualVariantSet().has(getCourseBaseCode(code)) &&
      !hasEquivalentInVirtual(code)
    ) {
      addToPool(code, `Core requirement for ${summary1.name}.`, false);
    }
  }
  for (const code of mandatory2) {
    if (
      !virtualVariantSet().has(code) &&
      !virtualVariantSet().has(getCourseBaseCode(code)) &&
      !hasEquivalentInVirtual(code)
    ) {
      addToPool(code, `Core requirement for ${summary2.name}.`, false);
    }
  }

  // Use a relaxed planning envelope solely to ask each single-major solver what IT still needs
  const unconstrainedSinglePrefs = (
    code: string,
    sub: string | null,
  ): PlannerPreferences => ({
    ...prefs,
    programCode: code,
    subplanId: sub,
    secondaryProgramCode: null,
    secondarySubplanId: null,
    targetGradTerm: "Spring 2032",
    maxCreditsPerSemester: 24,
  });

  const single1 = solveSingleMajor(virtualCourses, unconstrainedSinglePrefs(p1, s1));
  const single2 = solveSingleMajor(virtualCourses, unconstrainedSinglePrefs(p2, s2));

  const candsFrom1 = extractCandidatePoolFromSinglePlan(single1, virtualSet, excludedSet);
  const candsFrom2 = extractCandidatePoolFromSinglePlan(single2, virtualSet, excludedSet);

  // Also add dual-counting upper-div electives (courses matching approved rules in BOTH majors)
  const dualOverlapScored: Array<{ code: string; score: number }> = [];
  for (const cat of getAllCatalogCourses()) {
    if (virtualSet.has(cat.code) || excludedSet.has(cat.code)) continue;
    if (extractCourseLevel(cat.code) < 3000 || extractCourseLevel(cat.code) >= 5000) continue;
    if (STUDY_ABROAD_PREFIX_RE.test(cat.code) || isResearchOrHonorsSpecial(cat, cat.code)) continue;
    const t1 = getApprovedRequirementTagsForProgram(cat.code, p1, prefs.catalogYear, s1).filter(
      (t) => !t.id.startsWith("libed-") && t.id !== "writing-intensive",
    );
    const t2 = getApprovedRequirementTagsForProgram(cat.code, p2, prefs.catalogYear, s2).filter(
      (t) => !t.id.startsWith("libed-") && t.id !== "writing-intensive",
    );
    if (t1.length > 0 && t2.length > 0) {
      const prereqCheck = arePrerequisitesMet(cat.code, virtualSet, virtualSet);
      const missingCnt = prereqCheck.missingStrict.length + prereqCheck.missingConcurrent.length;
      const gpaBonus = (cat.grade_stats?.avg_gpa ?? 3.0) * 5;
      const majorDeptBonus =
        cat.department === summary1.name.split(" ")[0] ||
        cat.code.startsWith("EE ") ||
        cat.code.startsWith("CSCI ")
          ? 20
          : 0;
      const sc =
        (prereqCheck.met ? 100 : -missingCnt * 40) +
        (t1.length + t2.length) * 8 +
        majorDeptBonus +
        gpaBonus;
      dualOverlapScored.push({ code: cat.code, score: sc });
    }
  }
  const dualOverlapElectives = dualOverlapScored
    .sort((a, b) => b.score - a.score || a.code.localeCompare(b.code))
    .map((x) => x.code);

  // Round 2: Greedily pick required/overlap-optimal major courses using summary-only deficits
  let curEval1 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts1);
  let curEval2 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts2);

  // Precompute per-candidate tag membership for each major so we skip unnecessary eval calls
  const tags1Cache = new Map<string, Set<string>>();
  const tags2Cache = new Map<string, Set<string>>();
  const getTags1 = (code: string) => {
    let cached = tags1Cache.get(code);
    if (!cached) {
      cached = new Set(
        getApprovedRequirementTagsForProgram(code, p1, prefs.catalogYear, s1).map((t) => t.id),
      );
      tags1Cache.set(code, cached);
    }
    return cached;
  };
  const getTags2 = (code: string) => {
    let cached = tags2Cache.get(code);
    if (!cached) {
      cached = new Set(
        getApprovedRequirementTagsForProgram(code, p2, prefs.catalogYear, s2).map((t) => t.id),
      );
      tags2Cache.set(code, cached);
    }
    return cached;
  };

  // Round 2A: Fast linear commit of remaining single-major required / core / upper-div-WI picks
  const corePriorityCands = Array.from(
    new Set([
      ...candsFrom1.filter((c) => !c.isLibEdOnly).map((c) => c.code),
      ...candsFrom2.filter((c) => !c.isLibEdOnly).map((c) => c.code),
    ]),
  );
  for (const code of corePriorityCands) {
    if (virtualSet.has(code) || excludedSet.has(code) || hasEquivalentInVirtual(code)) continue;
    const def1 = computeSummaryMajorDeficit(curEval1);
    const def2 = computeSummaryMajorDeficit(curEval2);
    if (def1.coreDeficit <= 0.01 && def2.coreDeficit <= 0.01) break;

    const mayTouch1 = def1.coreDeficit > 0.01 && getTags1(code).size > 0;
    const mayTouch2 = def2.coreDeficit > 0.01 && getTags2(code).size > 0;
    if (!mayTouch1 && !mayTouch2) continue;

    const cat = getCatalogCourse(code);
    const tags = getCombinedRequirementTagsForPrograms(code, validPrograms, prefs.catalogYear).map(
      (t) => t.label,
    );
    const testEntry: StudentCourseInput = {
      course_code: code,
      title: cat?.title ?? code,
      credits: getCourseCredits(code),
      grade: null,
      term: "Planned",
      status: "planned",
      credit_source: "institutional",
      applied_requirements: tags.length > 0 ? tags : ["Degree Elective"],
    };
    const nextCourses = [...virtualCourses, testEntry];
    const nextEval1 = mayTouch1
      ? evaluateDegreeProgress(nextCourses, prefs.catalogYear, evalOpts1)
      : curEval1;
    const nextEval2 = mayTouch2
      ? evaluateDegreeProgress(nextCourses, prefs.catalogYear, evalOpts2)
      : curEval2;
    const nextDef1 = mayTouch1 ? computeSummaryMajorDeficit(nextEval1) : def1;
    const nextDef2 = mayTouch2 ? computeSummaryMajorDeficit(nextEval2) : def2;

    const coreDrop1 = def1.coreDeficit - nextDef1.coreDeficit;
    const coreDrop2 = def2.coreDeficit - nextDef2.coreDeficit;
    if (coreDrop1 > 0.05 || coreDrop2 > 0.05) {
      const whyParts: string[] = [];
      if (coreDrop1 > 0.05) whyParts.push(summary1.name);
      if (coreDrop2 > 0.05) whyParts.push(summary2.name);
      addToPool(code, `Satisfies ${whyParts.join(" & ")} core requirement.`, false);
      if (mayTouch1) curEval1 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts1);
      if (mayTouch2) curEval2 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts2);
    }
  }

  // Round 2B: Greedy overlap-optimal selection for remaining elective/lab/breadth pools
  const nonCore1 = candsFrom1.filter((c) => !c.isLibEdOnly).map((c) => c.code);
  const nonCore2 = candsFrom2.filter((c) => !c.isLibEdOnly).map((c) => c.code);
  const rankedElectivePool = Array.from(
    new Set([
      ...dualOverlapElectives.slice(0, 12),
      ...nonCore1,
      ...nonCore2,
      ...dualOverlapElectives.slice(12, 24),
    ]),
  );

  for (let iter = 0; iter < 30; iter++) {
    const def1 = computeSummaryMajorDeficit(curEval1);
    const def2 = computeSummaryMajorDeficit(curEval2);
    if (def1.totalDeficit <= 0.01 && def2.totalDeficit <= 0.01) break;

    const availCands = rankedElectivePool
      .filter((c) => !virtualSet.has(c) && !excludedSet.has(c) && !hasEquivalentInVirtual(c))
      .slice(0, 20);
    if (availCands.length === 0) break;

    const needCoreFirst = def1.coreDeficit > 0.01 || def2.coreDeficit > 0.01;
    let bestPick: { code: string; score: number; hits1: boolean; hits2: boolean } | null = null;

    for (const code of availCands) {
      const cat = getCatalogCourse(code);
      const cr = getCourseCredits(code);
      const t1Set = getTags1(code);
      const t2Set = getTags2(code);
      const mayTouch1 = def1.totalDeficit > 0.01 && t1Set.size > 0;
      const mayTouch2 = def2.totalDeficit > 0.01 && t2Set.size > 0;
      if (!mayTouch1 && !mayTouch2) continue;

      const tags = getCombinedRequirementTagsForPrograms(code, validPrograms, prefs.catalogYear).map(
        (t) => t.label,
      );
      const testEntry: StudentCourseInput = {
        course_code: code,
        title: cat?.title ?? code,
        credits: cr,
        grade: null,
        term: "Planned",
        status: "planned",
        credit_source: "institutional",
        applied_requirements: tags.length > 0 ? tags : ["Degree Elective"],
      };
      const nextCourses = [...virtualCourses, testEntry];
      const nextEval1 = mayTouch1
        ? evaluateDegreeProgress(nextCourses, prefs.catalogYear, evalOpts1)
        : curEval1;
      const nextEval2 = mayTouch2
        ? evaluateDegreeProgress(nextCourses, prefs.catalogYear, evalOpts2)
        : curEval2;
      const nextDef1 = mayTouch1 ? computeSummaryMajorDeficit(nextEval1) : def1;
      const nextDef2 = mayTouch2 ? computeSummaryMajorDeficit(nextEval2) : def2;

      const coreDelta =
        Math.max(0, def1.coreDeficit - nextDef1.coreDeficit) +
        Math.max(0, def2.coreDeficit - nextDef2.coreDeficit);
      const delta1 = Math.max(0, def1.totalDeficit - nextDef1.totalDeficit);
      const delta2 = Math.max(0, def2.totalDeficit - nextDef2.totalDeficit);
      const totalDelta = delta1 + delta2;
      if (totalDelta <= 0.05) continue;

      let tieScore = (needCoreFirst ? coreDelta * 250 : 0) + totalDelta * 100;
      if (delta1 > 0.05 && delta2 > 0.05) tieScore += 180; // Strongly prefer overlapping courses
      if (cat?.typical_offerings.includes("Fall") && cat?.typical_offerings.includes("Spring")) {
        tieScore += 6;
      }
      if (cat?.grade_stats?.avg_gpa != null) tieScore += cat.grade_stats.avg_gpa * 4;
      const hay = `${code} ${cat?.title ?? ""} ${cat?.description ?? ""}`.toLowerCase();
      for (const fav of prefs.favoriteSubjects) {
        if (fav.trim() && hay.includes(fav.trim().toLowerCase())) tieScore += 18;
      }
      for (const dis of prefs.dislikedSubjects) {
        if (dis.trim() && hay.includes(dis.trim().toLowerCase())) tieScore -= 80;
      }
      if (prefs.careerInterests.length > 0 && cat) {
        tieScore += cat.career_tags.filter((t) => prefs.careerInterests.includes(t)).length * 20;
      }

      if (!bestPick || tieScore > bestPick.score) {
        bestPick = { code, score: tieScore, hits1: delta1 > 0.05, hits2: delta2 > 0.05 };
      }
    }

    if (!bestPick) break;
    const whyParts: string[] = [];
    if (bestPick.hits1) whyParts.push(summary1.name);
    if (bestPick.hits2) whyParts.push(summary2.name);
    addToPool(bestPick.code, `Satisfies ${whyParts.join(" & ")} degree requirement.`, false);
    if (bestPick.hits1) curEval1 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts1);
    if (bestPick.hits2) curEval2 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts2);
  }

  // Round 3: Shared Liberal Education + remaining WI + remaining total degree credits
  const refreshMissingLibEd = () => {
    const map = new Map<string, MissingLibEdArea>();
    for (const a of [
      ...curEval1.outstandingSummary.missingLibEdAreas,
      ...curEval2.outstandingSummary.missingLibEdAreas,
    ]) {
      map.set(a.id, a);
    }
    return Array.from(map.values());
  };

  let remainingLibEd = refreshMissingLibEd();
  const libEdPool = Array.from(
    new Set([
      ...LIBED_PREFERRED_PAIRS,
      ...candsFrom1.filter((c) => c.isLibEdOnly).map((c) => c.code),
      ...candsFrom2.filter((c) => c.isLibEdOnly).map((c) => c.code),
      ...getAllCatalogCourses()
        .filter(
          (c) =>
            !excludedSet.has(c.code) &&
            !virtualSet.has(c.code) &&
            extractCourseLevel(c.code) < 5000 &&
            !STUDY_ABROAD_PREFIX_RE.test(c.code) &&
            !isResearchOrHonorsSpecial(c, c.code) &&
            (c.lib_ed_tags?.length ?? 0) > 0,
        )
        .sort((a, b) => (b.grade_stats?.avg_gpa ?? 0) - (a.grade_stats?.avg_gpa ?? 0))
        .slice(0, 80)
        .map((c) => c.code),
    ]),
  );

  for (let guard = 0; guard < 15 && remainingLibEd.length > 0; guard++) {
    const needsUpperWi =
      curEval1.outstandingSummary.remainingUpperDivWiCount > 0 ||
      curEval2.outstandingSummary.remainingUpperDivWiCount > 0;
    let bestCode: string | null = null;
    let bestScore = 0;

    for (const candCode of libEdPool) {
      if (virtualSet.has(candCode) || excludedSet.has(candCode)) continue;
      const cat = getCatalogCourse(candCode);
      if (!cat) continue;
      const tags = getCombinedRequirementTagsForPrograms(candCode, validPrograms, prefs.catalogYear);
      const candAreas = new Set(
        tags
          .map((t) => LIBED_AREA_BY_TAG_ID[t.id])
          .filter((id): id is string => Boolean(id)),
      );
      const hitCount = remainingLibEd.filter(
        (a) => candAreas.has(a.id) || Boolean(a.acceptedAreaIds?.some((id) => candAreas.has(id))),
      ).length;
      if (hitCount === 0) continue;
      let sc = hitCount * 40 + (cat.grade_stats?.avg_gpa ?? 3.0) * 5;
      if (needsUpperWi && cat.is_writing_intensive && extractCourseLevel(cat.code) >= 3000) {
        sc += 18;
      }
      if (LIBED_PREFERRED_PAIRS.includes(candCode)) sc += 25;
      if (sc > bestScore) {
        bestScore = sc;
        bestCode = candCode;
      }
    }

    if (!bestCode) break;
    addToPool(bestCode, "Satisfies shared Liberal Education requirements across both majors.", false);
    curEval1 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts1);
    curEval2 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts2);
    remainingLibEd = refreshMissingLibEd();
  }

  for (const area of remainingLibEd) {
    addToPool(
      area.defaultPlaceholderCode,
      `Reserved Liberal Education slot for ${area.name}.`,
      false,
      true,
    );
  }
  curEval1 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts1);
  curEval2 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts2);

  // Remaining Total / Upper-Div WI across either major
  for (let guard = 0; guard < 4; guard++) {
    const needTotalWi =
      curEval1.outstandingSummary.remainingTotalWiCount > 0 ||
      curEval2.outstandingSummary.remainingTotalWiCount > 0;
    const needUpperWi =
      curEval1.outstandingSummary.remainingUpperDivWiCount > 0 ||
      curEval2.outstandingSummary.remainingUpperDivWiCount > 0;
    if (!needTotalWi && !needUpperWi) break;

    const wiPick = getAllCatalogCourses()
      .filter((c) => {
        if (virtualSet.has(c.code) || excludedSet.has(c.code)) return false;
        if (!c.is_writing_intensive) return false;
        if (STUDY_ABROAD_PREFIX_RE.test(c.code) || isResearchOrHonorsSpecial(c, c.code)) return false;
        const lvl = extractCourseLevel(c.code);
        return needUpperWi ? lvl >= 3000 && lvl < 5000 : lvl >= 1000 && lvl < 5000;
      })
      .sort((a, b) => (b.grade_stats?.avg_gpa ?? 0) - (a.grade_stats?.avg_gpa ?? 0))[0];

    if (!wiPick) break;
    addToPool(wiPick.code, "Satisfies Writing Intensive graduation requirement.", false);
    curEval1 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts1);
    curEval2 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts2);
  }

  // Remaining Total Degree Credits across either major
  for (let guard = 0; guard < 12; guard++) {
    const remTotal = Math.max(
      curEval1.outstandingSummary.remainingTotalDegreeCreditsNeeded,
      curEval2.outstandingSummary.remainingTotalDegreeCreditsNeeded,
    );
    if (remTotal <= 0) break;
    const filler = getAllCatalogCourses()
      .filter(
        (c) =>
          !virtualSet.has(c.code) &&
          !excludedSet.has(c.code) &&
          c.credits_min >= 3 &&
          extractCourseLevel(c.code) >= 1000 &&
          extractCourseLevel(c.code) < 5000 &&
          !STUDY_ABROAD_PREFIX_RE.test(c.code) &&
          !isResearchOrHonorsSpecial(c, c.code),
      )
      .sort((a, b) => (b.grade_stats?.avg_gpa ?? 0) - (a.grade_stats?.avg_gpa ?? 0))[0];
    if (!filler) break;
    addToPool(filler.code, "Elective credits toward degree credit minimum.", false);
    curEval1 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts1);
    curEval2 = evaluateDegreeProgress(virtualCourses, prefs.catalogYear, evalOpts2);
  }

  // Round 4: Prereq & co-req closure across planned courses
  for (let pass = 0; pass < 3; pass++) {
    let addedPrereq = false;
    for (const [code, meta] of Array.from(plannedPool.entries())) {
      if (meta.isPlaceholder) continue;
      const cat = getCatalogCourse(code);
      if (!cat || cat.prerequisites_ast.length === 0) continue;
      const check = arePrerequisitesMet(code, virtualSet, virtualSet);
      if (check.met) continue;
      for (const clause of [...check.missingStrict, ...check.missingConcurrent]) {
        const pick = pickBestClauseOption(clause, virtualSet, excludedSet, prefs, false);
        if (pick) {
          addToPool(pick, `Required prerequisite for ${code}.`, false);
          addedPrereq = true;
        }
      }
    }
    if (!addedPrereq) break;
  }

  // Round 5: Place across semesterSlots respecting prerequisites, offerings, locks, and balance
  const buckets: Array<{
    term: string;
    season: "Fall" | "Spring" | "Summer";
    year: number;
    codes: string[];
    credits: number;
    reasons: Record<string, { why: string; locked: boolean; isPlaceholder?: boolean; alreadyEnrolled?: boolean }>;
  }> = semesterSlots.map((slot) => ({
    term: slot.term,
    season: slot.season,
    year: slot.year,
    codes: [],
    credits: 0,
    reasons: {},
  }));

  const bucketIdxByTerm = new Map(buckets.map((b, idx) => [b.term, idx]));
  const getCompletedBefore = (idx: number): Set<string> => {
    const prior = new Set(existingPriorCompleted);
    for (let k = 0; k < idx; k++) {
      for (const c of buckets[k].codes) prior.add(c);
    }
    return prior;
  };

  for (const [term, items] of enrolledByTerm.entries()) {
    const bIdx = bucketIdxByTerm.get(term);
    if (bIdx === undefined) continue;
    for (const item of items) {
      buckets[bIdx].codes.push(item.code);
      buckets[bIdx].credits += item.cr;
      buckets[bIdx].reasons[item.code] = {
        why: item.why,
        locked: true,
        alreadyEnrolled: true,
      };
    }
  }

  const placedCodes = new Set<string>();
  const placementNotes: string[] = [];
  for (const [code, term] of lockedTermByCode.entries()) {
    const bIdx = bucketIdxByTerm.get(term);
    const meta = plannedPool.get(code);
    if (bIdx === undefined || !meta) continue;
    const cr = meta.isPlaceholder ? 3 : getCourseCredits(code);
    buckets[bIdx].codes.push(code);
    buckets[bIdx].credits += cr;
    buckets[bIdx].reasons[code] = { ...meta, locked: true };
    placedCodes.add(code);
  }

  const unplacedCodes = Array.from(plannedPool.keys()).filter((c) => !placedCodes.has(c));
  const depthMemo = new Map<string, number>();
  const getPrereqDepth = (code: string, visiting = new Set<string>()): number => {
    if (depthMemo.has(code)) return depthMemo.get(code)!;
    if (visiting.has(code)) return 0;
    visiting.add(code);
    const cat = getCatalogCourse(code);
    let maxD = 0;
    for (const cl of cat?.prerequisites_ast ?? []) {
      let minOptD = Infinity;
      for (const opt of cl.anyOf) {
        const normOpt = normalizeCourseCode(opt);
        if (existingPriorCompleted.has(normOpt)) {
          minOptD = 0;
          break;
        }
        if (plannedPool.has(normOpt)) {
          minOptD = Math.min(minOptD, getPrereqDepth(normOpt, visiting) + (cl.allowConcurrent ? 0 : 1));
        }
      }
      if (Number.isFinite(minOptD)) maxD = Math.max(maxD, minOptD);
    }
    visiting.delete(code);
    depthMemo.set(code, maxD);
    return maxD;
  };

  const unplacedSet = new Set(unplacedCodes);
  const downstreamCountMap = new Map<string, number>();
  for (const code of unplacedCodes) {
    const cat = getCatalogCourse(code);
    for (const cl of cat?.prerequisites_ast ?? []) {
      for (const opt of cl.anyOf) {
        const normOpt = normalizeCourseCode(opt);
        if (unplacedSet.has(normOpt)) {
          downstreamCountMap.set(normOpt, (downstreamCountMap.get(normOpt) ?? 0) + 1);
        }
      }
    }
  }

  unplacedCodes.sort((a, b) => {
    const dDiff = getPrereqDepth(a) - getPrereqDepth(b);
    if (dDiff !== 0) return dDiff;
    const depDiff = (downstreamCountMap.get(b) ?? 0) - (downstreamCountMap.get(a) ?? 0);
    if (depDiff !== 0) return depDiff;
    const pA = plannedPool.get(a)?.isPlaceholder ? 1 : 0;
    const pB = plannedPool.get(b)?.isPlaceholder ? 1 : 0;
    if (pA !== pB) return pA - pB;
    const offA = getCatalogCourse(a)?.typical_offerings?.length || 2;
    const offB = getCatalogCourse(b)?.typical_offerings?.length || 2;
    if (offA !== offB) return offA - offB;
    return extractCourseLevel(b) - extractCourseLevel(a) || a.localeCompare(b);
  });

  const regularIndices = buckets
    .map((b, idx) => (b.season !== "Summer" ? idx : -1))
    .filter((i) => i >= 0);
  const totalRegularCap = Math.max(1, regularIndices.length);
  const totalNewRegularCredits = unplacedCodes.reduce(
    (s, c) => s + (plannedPool.get(c)?.isPlaceholder ? 3 : getCourseCredits(c)),
    0,
  );
  const enrolledRegularCredits = regularIndices.reduce((s, idx) => s + buckets[idx].credits, 0);
  const softTargetPerTerm = Math.min(
    prefs.maxCreditsPerSemester,
    Math.max(
      12,
      Math.ceil((totalNewRegularCredits + enrolledRegularCredits) / totalRegularCap + 0.5),
    ),
  );

  let remaining = [...unplacedCodes];
  for (let pass = 0; pass < 8 && remaining.length > 0; pass++) {
    const stillWaiting: string[] = [];
    let progress = false;

    for (const code of remaining) {
      const meta = plannedPool.get(code)!;
      const cr = meta.isPlaceholder ? 3 : getCourseCredits(code);
      const cat = meta.isPlaceholder ? undefined : getCatalogCourse(code);
      const allowSummer = !meta.isPlaceholder && isSummerOnlyCourse(cat);

      let placed = false;
      for (const strictCap of [softTargetPerTerm, prefs.maxCreditsPerSemester]) {
        for (let bIdx = 0; bIdx < buckets.length; bIdx++) {
          const b = buckets[bIdx];
          if (b.season === "Summer" && !allowSummer) continue;
          if (!meta.isPlaceholder && !isOfferedInSeason(cat, b.season)) continue;
          if (b.credits + cr > strictCap) continue;
          if (!meta.isPlaceholder) {
            const prior = getCompletedBefore(bIdx);
            const curSet = new Set(b.codes);
            if (!arePrerequisitesMet(code, prior, curSet).met) continue;
          }
          b.codes.push(code);
          b.credits += cr;
          b.reasons[code] = { ...meta };
          placed = true;
          progress = true;
          break;
        }
        if (placed) break;
      }
      if (!placed) stillWaiting.push(code);
    }

    remaining = stillWaiting;
    if (!progress) break;
  }

  for (const unplaced of remaining) {
    const cat = getCatalogCourse(unplaced);
    placementNotes.push(
      `Could not schedule ${unplaced}${cat ? ` (${cat.title})` : ""} by ${prefs.targetGradTerm} within ${prefs.maxCreditsPerSemester} cr/semester.`,
    );
  }

  if (regularIndices.length >= 2) {
    const prereqValid = new Map<string, boolean>();
    for (let k = 0; k < buckets.length; k++) {
      const prior = getCompletedBefore(k);
      const curSet = new Set(buckets[k].codes);
      for (const code of buckets[k].codes) {
        const reason = buckets[k].reasons[code];
        prereqValid.set(
          code,
          Boolean(reason?.isPlaceholder) || arePrerequisitesMet(code, prior, curSet).met,
        );
      }
    }

    const keepsValidMove = (movedCode: string, srcIdx: number, dstIdx: number): boolean => {
      const movedReason = buckets[dstIdx].reasons[movedCode];
      if (!movedReason?.isPlaceholder) {
        if (
          !arePrerequisitesMet(movedCode, getCompletedBefore(dstIdx), new Set(buckets[dstIdx].codes))
            .met
        ) {
          return false;
        }
      }
      if (dstIdx < srcIdx) return true;
      for (let k = srcIdx; k <= dstIdx; k++) {
        const curSet = new Set(buckets[k].codes);
        const prior = getCompletedBefore(k);
        for (const c of buckets[k].codes) {
          if (c === movedCode) continue;
          if (buckets[k].reasons[c]?.isPlaceholder || prereqValid.get(c) !== true) continue;
          if (!arePrerequisitesMet(c, prior, curSet).met) return false;
        }
      }
      return true;
    };

    for (let step = 0; step < 64; step++) {
      let bestMove: { srcIdx: number; dstIdx: number; code: string; cr: number; gain: number } | null = null;
      for (const srcIdx of regularIndices) {
        const src = buckets[srcIdx];
        for (const code of [...src.codes]) {
          const reason = src.reasons[code];
          if (!reason || reason.locked || reason.alreadyEnrolled) continue;
          const cr = reason.isPlaceholder ? 3 : getCourseCredits(code);
          const cat = reason.isPlaceholder ? undefined : getCatalogCourse(code);
          for (const dstIdx of regularIndices) {
            if (dstIdx === srcIdx) continue;
            const dst = buckets[dstIdx];
            if (dst.codes.includes(code)) continue;
            if (!reason.isPlaceholder && !isOfferedInSeason(cat, dst.season)) continue;
            if (dst.credits + cr > prefs.maxCreditsPerSemester) continue;
            const gain = Number((src.credits - dst.credits - cr).toFixed(2));
            if (gain <= 0.01) continue;

            const pos = src.codes.indexOf(code);
            src.codes.splice(pos, 1);
            src.credits = Number((src.credits - cr).toFixed(2));
            delete src.reasons[code];
            dst.codes.push(code);
            dst.credits = Number((dst.credits + cr).toFixed(2));
            dst.reasons[code] = reason;

            const ok = keepsValidMove(code, srcIdx, dstIdx);

            dst.codes.pop();
            dst.credits = Number((dst.credits - cr).toFixed(2));
            delete dst.reasons[code];
            src.codes.splice(pos, 0, code);
            src.credits = Number((src.credits + cr).toFixed(2));
            src.reasons[code] = reason;

            if (ok && (!bestMove || gain > bestMove.gain)) {
              bestMove = { srcIdx, dstIdx, code, cr, gain };
            }
          }
        }
      }
      if (!bestMove) break;
      const src = buckets[bestMove.srcIdx];
      const dst = buckets[bestMove.dstIdx];
      const pos = src.codes.indexOf(bestMove.code);
      const movedReason = src.reasons[bestMove.code]!;
      src.codes.splice(pos, 1);
      src.credits = Number((src.credits - bestMove.cr).toFixed(2));
      delete src.reasons[bestMove.code];
      dst.codes.push(bestMove.code);
      dst.credits = Number((dst.credits + bestMove.cr).toFixed(2));
      dst.reasons[bestMove.code] = movedReason;
    }
  }

  const priorRunning = new Set(existingPriorCompleted);
  const semesters: PlannedSemester[] = buckets.map((b) => {
    const currentSet = new Set(b.codes);
    const items: PlannedCourseItem[] = b.codes.map((code) => {
      const reason = b.reasons[code]!;
      const cat = getCatalogCourse(code);
      const tags = reason.isPlaceholder
        ? [reason.why]
        : getCombinedRequirementTagsForPrograms(code, validPrograms, prefs.catalogYear).map(
            (t) => t.label,
          );
      const prereqCheck = reason.isPlaceholder
        ? { met: true }
        : arePrerequisitesMet(code, priorRunning, currentSet);
      return {
        courseCode: code,
        title: cat?.title ?? code,
        credits: reason.isPlaceholder ? 3 : getCourseCredits(code),
        satisfiesRequirements: tags.length > 0 ? tags : ["Degree Elective"],
        whyRecommended: reason.why,
        prerequisites: cat?.prerequisites_raw?.trim() ? cat.prerequisites_raw : "None listed",
        prerequisitesMet: prereqCheck.met,
        offeringPattern: cat?.typical_offerings_label ?? "Unverified",
        offeringConfidence: cat?.offering_confidence ?? "unverified",
        gradeStats: cat?.grade_stats ?? null,
        locked: reason.locked,
        isPlaceholder: reason.isPlaceholder,
        alreadyEnrolled: reason.alreadyEnrolled,
      };
    });
    for (const code of b.codes) priorRunning.add(code);
    return {
      term: b.term,
      season: b.season,
      year: b.year,
      totalCredits: Number(items.reduce((s, c) => s + c.credits, 0).toFixed(2)),
      courses: items,
    };
  });

  const finalCombined: StudentCourseInput[] = [...existingCourses];
  for (const sem of semesters) {
    for (const item of sem.courses) {
      if (item.alreadyEnrolled) continue;
      finalCombined.push({
        course_code: item.courseCode,
        title: item.title,
        credits: item.credits,
        grade: null,
        term: sem.term,
        status: "planned",
        credit_source: "institutional",
        applied_requirements: item.satisfiesRequirements,
      });
    }
  }

  const postEval1 = evaluateDegreeProgress(finalCombined, prefs.catalogYear, evalOpts1);
  const postEval2 = evaluateDegreeProgress(finalCombined, prefs.catalogYear, evalOpts2);
  const dedupedNotes = collectCombinedFeasibilityNotes(
    postEval1,
    postEval2,
    p1,
    p2,
    placementNotes,
  );
  const totalPlannedCredits = Number(
    semesters.reduce((sum, s) => sum + s.totalCredits, 0).toFixed(2),
  );

  return {
    programCode: p1,
    subplanId: s1,
    secondaryProgramCode: p2,
    secondarySubplanId: s2,
    strategy: prefs.strategy,
    catalogYear: prefs.catalogYear,
    targetGradTerm: prefs.targetGradTerm,
    maxCreditsPerSemester: prefs.maxCreditsPerSemester,
    isFeasible: dedupedNotes.length === 0,
    feasibilityNotes: dedupedNotes,
    semesters,
    totalPlannedCredits,
    prePlanEvaluation: preEval1,
    postPlanEvaluation: postEval1,
    secondaryPostPlanEvaluation: postEval2,
    generatedAt: prefs.generatedAt ?? new Date().toISOString(),
  };
}
