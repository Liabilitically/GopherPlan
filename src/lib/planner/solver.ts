import {
  arePrerequisitesMet,
  getAllCatalogCourses,
  getApprovedRequirementTagsForCourse,
  getCatalogCourse,
  normalizeCourseCode,
  type CatalogCourse,
  type GradeStats,
  type OfferingConfidence,
} from "@/lib/catalog";
import {
  getDegreeProgramSpec,
  type DegreeProgramCatalogSpec,
} from "@/data/umn-ee-catalog-rules";
import { DEFAULT_PROGRAM_CODE, parseProgramSelectionKey } from "@/data/cse-majors";
import {
  getApprovedRequirementTagsForProgram,
  getCombinedRequirementTagsForPrograms,
  getCseProgramSpec,
} from "@/data/cse-program-specs";
import {
  collectCseFeasibilityNotes,
  generateCseProgramPlan,
} from "@/lib/planner/cse-solver";
import {
  collectCombinedFeasibilityNotes,
  generateDoubleMajorPlan,
} from "@/lib/planner/double-major-solver";
import {
  evaluateDegreeProgress,
  type DegreeEvaluationResult,
  type StudentCourseInput,
} from "@/lib/degree-engine/evaluator";
import {
  getNextPlanningTerm,
  getNextRegularTermAfter,
  parseTermOrdinal,
} from "@/lib/planner/terms";

export {
  parseTermOrdinal,
  getCurrentAcademicTerm,
  getNextPlanningTerm,
  getNextRegularTermAfter,
  getUpcomingGraduationTerms,
} from "@/lib/planner/terms";

export type PlanStrategy = "balanced" | "gpa" | "career";

export interface PlannerPreferences {
  programCode?: string | null;
  subplanId?: string | null;
  secondaryProgramCode?: string | null;
  secondarySubplanId?: string | null;
  catalogYear: string;
  targetGradTerm: string;
  maxCreditsPerSemester: number;
  strategy: PlanStrategy;
  careerInterests: string[];
  favoriteSubjects: string[];
  dislikedSubjects: string[];
  excludedCourses: string[];
  /** Map of normalized courseCode -> assigned semester term (e.g. "Fall 2027") */
  lockedAssignments: Record<string, string>;
  studentIsTransfer?: boolean;
  startAfterTerm?: string | null;
  referenceDate?: Date;
  generatedAt?: string;
  skipInterestCheck?: boolean;
}

export interface PlannedCourseItem {
  courseCode: string;
  title: string;
  credits: number;
  satisfiesRequirements: string[];
  whyRecommended: string;
  prerequisites: string;
  prerequisitesMet: boolean;
  offeringPattern: string;
  offeringConfidence: OfferingConfidence;
  gradeStats: GradeStats | null;
  locked: boolean;
  isPlaceholder?: boolean;
  alreadyEnrolled?: boolean;
}

export interface PlannedSemester {
  term: string;
  season: "Fall" | "Spring" | "Summer";
  year: number;
  totalCredits: number;
  courses: PlannedCourseItem[];
}

export interface GeneratedGraduationPlan {
  programCode?: string;
  subplanId?: string | null;
  secondaryProgramCode?: string | null;
  secondarySubplanId?: string | null;
  strategy: PlanStrategy;
  catalogYear: string;
  targetGradTerm: string;
  maxCreditsPerSemester: number;
  isFeasible: boolean;
  feasibilityNotes: string[];
  semesters: PlannedSemester[];
  totalPlannedCredits: number;
  prePlanEvaluation: DegreeEvaluationResult;
  postPlanEvaluation: DegreeEvaluationResult;
  secondaryPostPlanEvaluation?: DegreeEvaluationResult | null;
  interestConflict?: {
    message: string;
    activeInterests: string[];
  };
  generatedAt: string;
}

export function generateSemesterSequence(
  startAfterTerm: string | null | undefined,
  targetGradTerm: string,
  referenceDate: Date = new Date(),
): Array<{ term: string; season: "Fall" | "Spring" | "Summer"; year: number; order: number }> {
  const target = parseTermOrdinal(targetGradTerm);
  if (!target) return [];

  const nextAfterExplicit = startAfterTerm ? getNextRegularTermAfter(startAfterTerm) : null;
  const fallbackFirst = parseTermOrdinal(getNextPlanningTerm(referenceDate))!;
  const startParsed = nextAfterExplicit ? parseTermOrdinal(nextAfterExplicit)! : fallbackFirst;

  let currentYear = startParsed.year;
  let currentSeason: "Fall" | "Spring" | "Summer" = startParsed.season;

  const terms: Array<{
    term: string;
    season: "Fall" | "Spring" | "Summer";
    year: number;
    order: number;
  }> = [];
  for (let i = 0; i < 32; i++) {
    const label = `${currentSeason} ${currentYear}`;
    const ord = parseTermOrdinal(label)!;
    if (ord.order > target.order) break;
    terms.push({
      term: label,
      season: currentSeason,
      year: currentYear,
      order: ord.order,
    });
    if (currentSeason === "Spring") {
      currentSeason = "Summer";
    } else if (currentSeason === "Summer") {
      currentSeason = "Fall";
    } else {
      currentSeason = "Spring";
      currentYear += 1;
    }
  }
  return terms;
}

function isOfferedInSeason(
  course: CatalogCourse | undefined,
  season: "Fall" | "Spring" | "Summer",
): boolean {
  if (!course || course.offering_confidence === "unverified" || course.typical_offerings.length === 0) {
    return true;
  }
  return course.typical_offerings.includes(season);
}

function scoreCandidateCourse(
  course: CatalogCourse,
  prefs: PlannerPreferences,
  context: {
    neededBreadthAreas: Set<string>;
    depthCandidateAreas: Set<string>;
    needsLab: boolean;
    needsCoreEe: boolean;
    needsUpperDivMajorWi: boolean;
    remainingTechCredits: number;
    spec: DegreeProgramCatalogSpec;
  },
): number {
  let score = 0;

  // Credit-fit bonus: avoid leaving 1-credit orphan gaps that force an extra 3-credit course
  const cr = course.credits_min > 0 ? course.credits_min : 3;
  if (context.remainingTechCredits > 0) {
    if (cr === context.remainingTechCredits) {
      score += 36;
    } else if (context.remainingTechCredits - cr >= 3 || context.remainingTechCredits === cr) {
      score += 8;
    } else if (context.remainingTechCredits < 6 && context.remainingTechCredits - cr > 0) {
      // Leaving 1 or 2 credits forces another full course
      score -= 22;
    }
  }

  // 1. Requirement synergy efficiency
  const tags = getApprovedRequirementTagsForCourse(course.code, context.spec);
  if (context.needsLab && context.spec.technicalElectives.labRequirement.approvedLabCourses.includes(course.code)) {
    score += 45;
  }
  if (context.needsUpperDivMajorWi && context.spec.writingIntensive.upperDivMajorWiOptions.includes(course.code)) {
    score += 40;
  }
  if (context.needsCoreEe && (course.code.startsWith("EE 4") || course.code.startsWith("EE 5") || course.code === "CSCI 4203" || course.code === "CSCI 5204")) {
    score += 20;
  }
  for (const area of context.spec.technicalElectives.breadthAndDepth.specialtyAreas) {
    if (area.courses.includes(course.code)) {
      if (context.neededBreadthAreas.has(area.id)) score += 38;
      else if (context.depthCandidateAreas.has(area.id)) score += 32;
    }
  }
  if (tags.length > 0) score += Math.min(tags.length, 3) * 3;

  // Prefer courses whose credit value fits cleanly into the remaining credit target without overshooting
  // (handled via remainingCredits context if passed)

  // 2. Career relevance
  const careerWeight = prefs.strategy === "career" ? 42 : prefs.strategy === "balanced" ? 24 : 10;
  const matchingCareers = course.career_tags.filter((t) => prefs.careerInterests.includes(t));
  score += matchingCareers.length * careerWeight;

  // 3. Historical GopherGrades
  const gpaWeight = prefs.strategy === "gpa" ? 45 : prefs.strategy === "balanced" ? 18 : 8;
  if (course.grade_stats?.a_rate != null) {
    const reliability = Math.min(1, course.grade_stats.total_students / 30);
    score += course.grade_stats.a_rate * gpaWeight * reliability;
  }
  if (course.grade_stats?.avg_gpa != null) {
    score += (course.grade_stats.avg_gpa / 4.0) * (gpaWeight * 0.4);
  }

  // 4. Offering flexibility bonus
  if (course.typical_offerings.includes("Fall") && course.typical_offerings.includes("Spring")) {
    score += 4;
  }

  // 5. Favorite / Disliked subjects
  const haystack = `${course.code} ${course.department} ${course.title} ${course.description}`.toLowerCase();
  for (const fav of prefs.favoriteSubjects) {
    if (fav.trim() && haystack.includes(fav.trim().toLowerCase())) {
      score += 18;
    }
  }
  for (const dis of prefs.dislikedSubjects) {
    if (dis.trim() && haystack.includes(dis.trim().toLowerCase())) {
      score -= 80;
    }
  }

  // Prefer regular 4xxx/5xxx structured EE courses over non-EE cross-lists
  if (course.code.startsWith("EE 4")) score += 6;
  if (course.code.startsWith("EE 5")) score += 2;

  return score;
}

function buildCourseMeta(
  code: string,
  whyRecommended: string,
  satisfiesRequirements: string[],
  locked: boolean,
  priorCompleted: Set<string>,
  currentTermSet: Set<string>,
  isPlaceholder = false,
  alreadyEnrolled = false,
): PlannedCourseItem {
  const cat = getCatalogCourse(code);
  const prereqCheck = arePrerequisitesMet(code, priorCompleted, currentTermSet);

  return {
    courseCode: code,
    title: cat?.title ?? code,
    credits: cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 3,
    satisfiesRequirements,
    whyRecommended,
    prerequisites: cat?.prerequisites_raw?.trim() ? cat.prerequisites_raw : "None listed",
    prerequisitesMet: prereqCheck.met,
    offeringPattern: cat?.typical_offerings_label ?? "Unverified",
    offeringConfidence: cat?.offering_confidence ?? "unverified",
    gradeStats: cat?.grade_stats ?? null,
    locked,
    isPlaceholder,
    alreadyEnrolled,
  };
}

/**
 * Generates a deterministic, constraint-verified semester-by-semester graduation plan.
 * Evaluates hard requirements first, orders prerequisites topologically across valid
 * offering semesters, respects credit caps and locks, and verifies the resulting plan
 * with the Degree Requirement Engine.
 */
function collectActiveInterestLabels(prefs: PlannerPreferences): string[] {
  const labels: string[] = [];
  if (prefs.careerInterests.length > 0) {
    labels.push(`Career interests: ${prefs.careerInterests.join(", ")}`);
  }
  if (prefs.favoriteSubjects.length > 0) {
    labels.push(`Preferred topics: ${prefs.favoriteSubjects.join(", ")}`);
  }
  if (prefs.dislikedSubjects.length > 0) {
    labels.push(`Areas to avoid: ${prefs.dislikedSubjects.join(", ")}`);
  }
  return labels;
}

function applyInterestConflictCheck(
  existingCourses: StudentCourseInput[],
  plan: GeneratedGraduationPlan,
  prefs: PlannerPreferences,
): GeneratedGraduationPlan {
  if (plan.isFeasible || prefs.skipInterestCheck) {
    return plan;
  }
  const activeInterests = collectActiveInterestLabels(prefs);
  if (activeInterests.length === 0) {
    return plan;
  }

  const baseline = generateRawGraduationPlan(existingCourses, {
    ...prefs,
    careerInterests: [],
    favoriteSubjects: [],
    dislikedSubjects: [],
    skipInterestCheck: true,
  });

  if (
    baseline.isFeasible ||
    baseline.feasibilityNotes.length < plan.feasibilityNotes.length
  ) {
    const message =
      "We are not able to generate a valid graduation plan that matches your selected interests. Please remove those interests from your profile to create a successful graduation plan.";
    return {
      ...plan,
      interestConflict: {
        message,
        activeInterests,
      },
      feasibilityNotes: Array.from(new Set([message, ...plan.feasibilityNotes])),
    };
  }

  return plan;
}

function generateRawGraduationPlan(
  existingCourses: StudentCourseInput[],
  prefs: PlannerPreferences,
): GeneratedGraduationPlan {
  if (prefs.secondaryProgramCode) {
    const { programCode: primaryCode } = parseProgramSelectionKey(prefs.programCode);
    const { programCode: secCode } = parseProgramSelectionKey(prefs.secondaryProgramCode);
    if (secCode && secCode !== primaryCode) {
      return generateDoubleMajorPlan(existingCourses, prefs, generateRawGraduationPlan);
    }
  }
  if (prefs.programCode) {
    const { programCode } = parseProgramSelectionKey(prefs.programCode);
    if (programCode !== DEFAULT_PROGRAM_CODE) {
      return generateCseProgramPlan(existingCourses, prefs);
    }
  }
  const spec = getDegreeProgramSpec(prefs.catalogYear);
  const preEval = evaluateDegreeProgress(existingCourses, prefs.catalogYear, {
    studentIsTransfer: prefs.studentIsTransfer,
  });

  const refDate = prefs.referenceDate ?? new Date();
  const excludedSet = new Set(prefs.excludedCourses.map(normalizeCourseCode));
  const nextUpcoming = getNextPlanningTerm(refDate);

  const semesterSlots = prefs.startAfterTerm
    ? generateSemesterSequence(prefs.startAfterTerm, prefs.targetGradTerm, refDate)
    : generateSemesterSequence(null, prefs.targetGradTerm, refDate);

  const feasibilityNotes: string[] = [];

  if (semesterSlots.length === 0) {
    return {
      strategy: prefs.strategy,
      catalogYear: spec.catalogYear,
      targetGradTerm: prefs.targetGradTerm,
      maxCreditsPerSemester: prefs.maxCreditsPerSemester,
      isFeasible: false,
      feasibilityNotes: [
        `No planning semesters remain between your current planning start (${prefs.startAfterTerm ? `after ${prefs.startAfterTerm}` : nextUpcoming}) and target graduation term (${prefs.targetGradTerm}). Extend your target graduation semester.`,
      ],
      semesters: [],
      totalPlannedCredits: 0,
      prePlanEvaluation: preEval,
      postPlanEvaluation: preEval,
      generatedAt: new Date().toISOString(),
    };
  }

  // Build mutable working list of semesters
  const buckets: Array<{
    term: string;
    season: "Fall" | "Spring" | "Summer";
    year: number;
    order: number;
    codes: string[];
    credits: number;
    reasons: Record<
      string,
      {
        why: string;
        reqs: string[];
        locked: boolean;
        isPlaceholder?: boolean;
        alreadyEnrolled?: boolean;
      }
    >;
  }> = semesterSlots.map((s) => ({
    ...s,
    codes: [],
    credits: 0,
    reasons: {},
  }));

  const termIndexByName = new Map(buckets.map((b, i) => [b.term, i]));
  const scheduledSet = new Set<string>();
  const existingValidSet = new Set<string>();
  const priorCompletedSet = new Set<string>();

  // Partition existing coursework: completed/prior courses precede buckets[0],
  // while future/upcoming in_progress or planned courses populate their planned semester bucket.
  for (const c of existingCourses) {
    if (c.status === "needs_review") continue;
    const normCode = normalizeCourseCode(c.course_code);
    existingValidSet.add(normCode);

    const parsedTerm = c.term ? parseTermOrdinal(c.term) : null;
    const canonicalTerm = parsedTerm ? `${parsedTerm.season} ${parsedTerm.year}` : null;
    const bucketIdx =
      c.status !== "completed" && canonicalTerm ? termIndexByName.get(canonicalTerm) : undefined;

    if (bucketIdx !== undefined) {
      const b = buckets[bucketIdx];
      if (!b.codes.includes(normCode)) {
        const cat = getCatalogCourse(normCode);
        const cr =
          Number(c.credits) > 0
            ? Number(c.credits)
            : cat?.credits_min && cat.credits_min > 0
              ? cat.credits_min
              : 3;
        const tags = getApprovedRequirementTagsForCourse(normCode, spec).map((t) => t.label);
        const reqs =
          tags.length > 0
            ? tags
            : c.applied_requirements && c.applied_requirements.length > 0
              ? c.applied_requirements
              : ["Program Coursework"];
        b.codes.push(normCode);
        b.credits += cr;
        b.reasons[normCode] = {
          why:
            c.status === "in_progress"
              ? "Registered / in progress for this upcoming semester from your APAS report."
              : "Included from your planned course list.",
          reqs,
          locked: true,
          alreadyEnrolled: true,
        };
        scheduledSet.add(normCode);
      }
    } else {
      priorCompletedSet.add(normCode);
    }
  }

  // Normalize locked assignments
  const lockedByCode = new Map<string, string>();
  for (const [rawCode, term] of Object.entries(prefs.lockedAssignments)) {
    const code = normalizeCourseCode(rawCode);
    if (!existingValidSet.has(code) && termIndexByName.has(term)) {
      lockedByCode.set(code, term);
    }
  }

  // Place locked courses first
  for (const [code, term] of lockedByCode.entries()) {
    const idx = termIndexByName.get(term);
    if (idx === undefined) continue;
    const cat = getCatalogCourse(code);
    const cr = cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 3;
    const tags = getApprovedRequirementTagsForCourse(code, spec).map((t) => t.label);
    buckets[idx].codes.push(code);
    buckets[idx].credits += cr;
    buckets[idx].reasons[code] = {
      why: "Locked into this semester by your plan edit.",
      reqs: tags.length > 0 ? tags : ["Degree Elective"],
      locked: true,
    };
    scheduledSet.add(code);
    if (buckets[idx].credits > prefs.maxCreditsPerSemester) {
      feasibilityNotes.push(
        `Locked courses in ${term} total ${buckets[idx].credits} credits, exceeding your ${prefs.maxCreditsPerSemester}-credit limit.`,
      );
    }
  }

  // Helper: compute cumulative courses BEFORE bucketIdx (completed/prior + earlier buckets)
  const getCompletedBefore = (bucketIdx: number): Set<string> => {
    const s = new Set(priorCompletedSet);
    for (let i = 0; i < bucketIdx; i++) {
      for (const c of buckets[i].codes) s.add(c);
    }
    return s;
  };

  // Helper: place a course into the earliest valid semester respecting prereqs, offerings, and credit cap
  const placeCourse = (
    code: string,
    why: string,
    reqs: string[],
    minBucketIdx = 0,
    isPlaceholder = false,
  ): boolean => {
    const norm = normalizeCourseCode(code);
    if (existingValidSet.has(norm) || scheduledSet.has(norm)) return true;
    if (excludedSet.has(norm)) {
      feasibilityNotes.push(
        `${norm} is required or needed for ${reqs.join(", ")}, but is currently in your excluded courses list.`,
      );
      return false;
    }

    const cat = getCatalogCourse(norm);
    const cr = cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 3;

    // Try balancing across semesters while preferring earliest valid placement for prereq chains
    for (let i = minBucketIdx; i < buckets.length; i++) {
      const b = buckets[i];
      if (b.season === "Summer") continue;
      if (b.credits + cr > prefs.maxCreditsPerSemester) continue;
      if (!isPlaceholder && !isOfferedInSeason(cat, b.season)) continue;

      const prior = getCompletedBefore(i);
      const current = new Set(b.codes);
      const prereqCheck = arePrerequisitesMet(norm, prior, current);
      if (!prereqCheck.met) continue;

      b.codes.push(norm);
      b.credits += cr;
      b.reasons[norm] = { why, reqs, locked: false, isPlaceholder };
      scheduledSet.add(norm);
      return true;
    }

    return false;
  };

  // Iterative deterministic solver loop:
  // 1. Place explicit required courses (Admission -> Foundational -> Required EE -> Senior Design)
  //    expanding missing prerequisite closures first!
  const requiredQueue: Array<{ code: string; why: string; reqs: string[] }> = [];

  if (preEval.outstandingSummary.missingFirstYearExperience) {
    requiredQueue.push({
      code: "CSE 1001",
      why: "Required First-Year Experience for CSE students.",
      reqs: ["First-Year Experience"],
    });
  }

  for (const adm of preEval.outstandingSummary.missingAdmissionGroups) {
    // Pick the first valid path not excluded
    const chosenPath =
      adm.options.find((p) => p.every((c) => !excludedSet.has(c))) ?? adm.options[0];
    if (chosenPath) {
      for (const c of chosenPath) {
        if (!existingValidSet.has(c)) {
          requiredQueue.push({
            code: c,
            why: `Required for Admission to the Electrical Engineering major (${adm.label}).`,
            reqs: [`Admission: ${adm.label}`],
          });
        }
      }
    }
  }

  for (const fnd of preEval.outstandingSummary.missingFoundationalGroups) {
    const chosenPath =
      fnd.options.find((p) => p.every((c) => !excludedSet.has(c))) ?? fnd.options[0];
    if (chosenPath) {
      for (const c of chosenPath) {
        if (!existingValidSet.has(c)) {
          requiredQueue.push({
            code: c,
            why: `Required foundational math/science requirement (${fnd.label}).`,
            reqs: [fnd.label],
          });
        }
      }
    }
  }

  for (const reqCode of preEval.outstandingSummary.missingRequiredCourses) {
    if (reqCode === spec.technicalElectives.seniorDesignCourse) continue; // schedule capstone after prereqs
    requiredQueue.push({
      code: reqCode,
      why: "Mandatory core Electrical Engineering course required for the B.E.E. degree.",
      reqs: ["Required EE Courses"],
    });
  }

  // Schedule required courses in topological passes
  let unresolvedRequired = [...requiredQueue];
  for (let pass = 0; pass < buckets.length + 2 && unresolvedRequired.length > 0; pass++) {
    const nextUnresolved: typeof unresolvedRequired = [];
    for (const item of unresolvedRequired) {
      const placed = placeCourse(item.code, item.why, item.reqs, 0);
      if (!placed) nextUnresolved.push(item);
    }
    if (nextUnresolved.length === unresolvedRequired.length) break;
    unresolvedRequired = nextUnresolved;
  }

  for (const unplaced of unresolvedRequired) {
    feasibilityNotes.push(
      `Could not schedule mandatory course ${unplaced.code} (${unplaced.reqs.join(", ")}) before ${prefs.targetGradTerm} within ${prefs.maxCreditsPerSemester} cr/sem while respecting prerequisites and offering terms.`,
    );
  }

  // Schedule Senior Design Project (EE 4951W) in the latest feasible semester (or earliest if tight)
  if (preEval.outstandingSummary.needsSeniorDesign && !scheduledSet.has(spec.technicalElectives.seniorDesignCourse)) {
    const srCode = spec.technicalElectives.seniorDesignCourse;
    let placedSr = false;
    // Try placing in the final semester first so students take Capstone in senior year, fallback earlier
    for (let i = buckets.length - 1; i >= 0; i--) {
      if (
        placeCourse(
          srCode,
          "Mandatory Senior Design capstone that also fulfills 4 Core EE credits and Upper-Division Writing Intensive in the major.",
          [
            "Senior Design Project",
            "Core 4xxx/5xxx EE Technical Elective",
            "Upper-Division Writing Intensive in Major",
          ],
          i,
        )
      ) {
        placedSr = true;
        break;
      }
    }
    if (!placedSr) {
      feasibilityNotes.push(
        `Could not schedule Senior Design (${srCode}) before ${prefs.targetGradTerm} (requires EE 3015, EE 3115, EE 3101 completed prior, plus 4 credits available).`,
      );
    }
  }

  // 2. Iteratively select & schedule electives until ALL remaining degree rules pass!
  const NON_STANDARD_AUTO_ELECTIVES = new Set([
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
  const allCatalog = getAllCatalogCourses();
  const equivPartner = new Map<string, string>();
  for (const [a, b] of spec.technicalElectives.equivalentCoursePairs) {
    equivPartner.set(a, b);
    equivPartner.set(b, a);
  }
  const hasEquivalentScheduled = (code: string) => {
    const partner = equivPartner.get(code);
    return partner ? existingValidSet.has(partner) || scheduledSet.has(partner) : false;
  };

  const approvedTechPool = allCatalog.filter((c) => {
    if (
      existingValidSet.has(c.code) ||
      scheduledSet.has(c.code) ||
      excludedSet.has(c.code) ||
      NON_STANDARD_AUTO_ELECTIVES.has(c.code)
    ) {
      return false;
    }
    const tags = getApprovedRequirementTagsForCourse(c.code, spec);
    return tags.some(
      (t) =>
        t.id === "core-ee-electives" ||
        t.id === spec.technicalElectives.labRequirement.id ||
        t.id.startsWith("area-") ||
        t.id === spec.technicalElectives.additionalElectives.id,
    );
  });

  // Helper to get current combined course list including newly scheduled courses
  const buildCombinedCourses = (): StudentCourseInput[] => {
    const combined = [...existingCourses];
    for (const b of buckets) {
      for (const code of b.codes) {
        if (b.reasons[code]?.alreadyEnrolled) continue;
        const cat = getCatalogCourse(code);
        combined.push({
          course_code: code,
          title: cat?.title ?? code,
          credits: cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 3,
          grade: null,
          term: b.term,
          status: "planned",
          credit_source: "institutional",
          applied_requirements: b.reasons[code]?.reqs ?? [],
        });
      }
    }
    return combined;
  };

  for (let iter = 0; iter < 24; iter++) {
    const curEval = evaluateDegreeProgress(buildCombinedCourses(), prefs.catalogYear, {
      studentIsTransfer: prefs.studentIsTransfer,
    });
    const out = curEval.outstandingSummary;

    const needsMoreTechOrMajor =
      out.remainingLabCoursesNeeded > 0 ||
      out.remainingCoreEeCreditsNeeded > 0 ||
      out.remainingTechElectiveCreditsNeeded > 0 ||
      out.remainingBreadthAreasNeeded > 0 ||
      out.needsDepthCourse ||
      out.remainingMajorCreditsNeeded > 0 ||
      out.remainingUpperDivMajorCreditsNeeded > 0;

    if (!needsMoreTechOrMajor) break;

    const neededBreadthAreas = new Set(
      Object.entries(out.breadthAreaCounts)
        .filter(([, arr]) => arr.length === 0)
        .map(([aid]) => aid),
    );
    const depthCandidateAreas = new Set(
      Object.entries(out.breadthAreaCounts)
        .filter(([, arr]) => arr.length === 1)
        .map(([aid]) => aid),
    );

    const remainingPool = approvedTechPool.filter(
      (c) =>
        !scheduledSet.has(c.code) &&
        !excludedSet.has(c.code) &&
        !hasEquivalentScheduled(c.code),
    );

    // Filter to courses that actually advance at least one remaining requirement!
    const usefulCandidates = remainingPool.filter((c) => {
      const isCoreEe =
        (spec.technicalElectives.coreEePrefixes.some((p) => c.code.startsWith(p)) ||
          spec.technicalElectives.coreEeCrossListedAllowed.includes(c.code)) &&
        !spec.technicalElectives.coreEeExcluded.includes(c.code);
      const isLab = spec.technicalElectives.labRequirement.approvedLabCourses.includes(c.code);
      const areas = spec.technicalElectives.breadthAndDepth.specialtyAreas
        .filter((a) => a.courses.includes(c.code))
        .map((a) => a.id);

      if (out.remainingLabCoursesNeeded > 0 && isLab) return true;
      if (out.remainingBreadthAreasNeeded > 0 && areas.some((aid) => neededBreadthAreas.has(aid))) {
        return true;
      }
      if (out.needsDepthCourse && areas.some((aid) => depthCandidateAreas.has(aid))) {
        return true;
      }
      if (out.remainingCoreEeCreditsNeeded > 0 && isCoreEe) return true;
      if (
        (out.remainingTechElectiveCreditsNeeded > 0 || out.remainingMajorCreditsNeeded > 0) &&
        (isCoreEe || out.remainingAdditionalTechElectiveCap >= (c.credits_min || 3))
      ) {
        // Don't pick 1-credit seminar if 3+ credits are needed and better options exist, allow 3-4 cr
        return (c.credits_min || 3) >= 1;
      }
      return false;
    });

    if (usefulCandidates.length === 0) {
      feasibilityNotes.push(
        "No remaining approved technical elective courses satisfy your open constraints (check excluded courses).",
      );
      break;
    }

    usefulCandidates.sort((a, b) => {
      const sa = scoreCandidateCourse(a, prefs, {
        neededBreadthAreas,
        depthCandidateAreas,
        needsLab: out.remainingLabCoursesNeeded > 0,
        needsCoreEe: out.remainingCoreEeCreditsNeeded > 0,
        needsUpperDivMajorWi: out.missingUpperDivMajorWi,
        remainingTechCredits: Math.max(out.remainingTechElectiveCreditsNeeded, out.remainingMajorCreditsNeeded),
        spec,
      });
      const sb = scoreCandidateCourse(b, prefs, {
        neededBreadthAreas,
        depthCandidateAreas,
        needsLab: out.remainingLabCoursesNeeded > 0,
        needsCoreEe: out.remainingCoreEeCreditsNeeded > 0,
        needsUpperDivMajorWi: out.missingUpperDivMajorWi,
        remainingTechCredits: Math.max(out.remainingTechElectiveCreditsNeeded, out.remainingMajorCreditsNeeded),
        spec,
      });
      if (sb !== sa) return sb - sa;
      return a.code.localeCompare(b.code);
    });

    // Place the top-ranked feasible candidate into the least-loaded valid semester
    let placedOne = false;
    for (const candidate of usefulCandidates) {
      // Sort bucket indices by lowest current credit load (workload balance!) while obeying prereqs/offerings
      const bucketOrder = buckets
        .map((b, idx) => ({ idx, credits: b.credits }))
        .sort((x, y) => x.credits - y.credits || x.idx - y.idx);

      for (const { idx } of bucketOrder) {
        const b = buckets[idx];
        if (b.season === "Summer") continue;
        const cr = candidate.credits_min > 0 ? candidate.credits_min : 3;
        if (b.credits + cr > prefs.maxCreditsPerSemester) continue;
        if (!isOfferedInSeason(candidate, b.season)) continue;
        const prereq = arePrerequisitesMet(candidate.code, getCompletedBefore(idx), new Set(b.codes));
        if (!prereq.met) continue;

        const reqReasons: string[] = [];
        const whyParts: string[] = [];

        const matchingAreas = spec.technicalElectives.breadthAndDepth.specialtyAreas.filter((a) =>
          a.courses.includes(candidate.code),
        );
        if (out.remainingLabCoursesNeeded > 0 && spec.technicalElectives.labRequirement.approvedLabCourses.includes(candidate.code)) {
          reqReasons.push("EE Laboratory Requirement");
          whyParts.push("satisfies an open EE lab slot");
        }
        const newAreaHit = matchingAreas.find((a) => neededBreadthAreas.has(a.id));
        const depthAreaHit = matchingAreas.find((a) => depthCandidateAreas.has(a.id));
        if (out.remainingBreadthAreasNeeded > 0 && newAreaHit) {
          reqReasons.push(`Breadth: ${newAreaHit.name}`);
          whyParts.push(`expands breadth into ${newAreaHit.name}`);
        } else if (out.needsDepthCourse && depthAreaHit) {
          reqReasons.push(`Depth: ${depthAreaHit.name}`);
          whyParts.push(`completes your 2-course depth sequence in ${depthAreaHit.name}`);
        }
        if (
          out.remainingCoreEeCreditsNeeded > 0 &&
          (candidate.code.startsWith("EE 4") || candidate.code.startsWith("EE 5") || candidate.code === "CSCI 4203" || candidate.code === "CSCI 5204")
        ) {
          reqReasons.push("Core 4xxx/5xxx EE Electives");
        }
        if (reqReasons.length === 0) {
          reqReasons.push("Technical Elective Credits");
        }

        const matchedCareerTags = candidate.career_tags.filter((t) =>
          prefs.careerInterests.includes(t),
        );
        if (matchedCareerTags.length > 0) {
          whyParts.push(`aligns with ${matchedCareerTags.join(", ").replaceAll("-", " ")}`);
        }
        if (candidate.grade_stats?.a_rate != null) {
          whyParts.push(
            `has a ${Math.round(candidate.grade_stats.a_rate * 100)}% historical A/A- rate (GopherGrades, n=${candidate.grade_stats.total_students})`,
          );
        }

        const whyText =
          whyParts.length > 0
            ? `Recommended because it ${whyParts.join(" and ")}.`
            : "Approved upper-division technical elective advancing your remaining credit requirements.";

        b.codes.push(candidate.code);
        b.credits += cr;
        b.reasons[candidate.code] = { why: whyText, reqs: reqReasons, locked: false };
        scheduledSet.add(candidate.code);
        placedOne = true;
        break;
      }
      if (placedOne) break;
    }

    if (!placedOne) {
      feasibilityNotes.push(
        `Insufficient room before ${prefs.targetGradTerm} (${prefs.maxCreditsPerSemester} cr/sem cap) or unmet prerequisite/offering-season constraints for remaining technical electives.`,
      );
      break;
    }
  }

  // 3. Check for remaining First-Year Writing, Liberal Education (preferring multi-requirement courses), & Writing Intensive
  const midEvalInit = evaluateDegreeProgress(buildCombinedCourses(), prefs.catalogYear, {
    studentIsTransfer: prefs.studentIsTransfer,
  });

  if (midEvalInit.outstandingSummary.missingFirstYearWriting) {
    const fywCode = spec.writingIntensive.firstYearWritingCourses.find(
      (c) => !existingValidSet.has(c) && !scheduledSet.has(c) && !excludedSet.has(c),
    );
    if (fywCode) {
      const placed = placeCourse(
        fywCode,
        "Satisfies the required First-Year Writing requirement and counts toward Lower-Division Writing Intensive.",
        ["First-Year Writing", "Writing Intensive"],
        0,
        true,
      );
      if (!placed) {
        feasibilityNotes.push(
          `Could not fit First-Year Writing (${fywCode}) before ${prefs.targetGradTerm}.`,
        );
      }
    }
  }

  for (let leIter = 0; leIter < 12; leIter++) {
    const curLeEval = evaluateDegreeProgress(buildCombinedCourses(), prefs.catalogYear, {
      studentIsTransfer: prefs.studentIsTransfer,
    });
    const missingAreas = curLeEval.outstandingSummary.missingLibEdAreas;
    if (missingAreas.length === 0) break;

    const areaIdByTagId: Record<string, string> = {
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
    };

    const candidateCodes = new Set<string>(missingAreas.map((a) => a.defaultPlaceholderCode));
    for (const c of allCatalog) {
      if (c.lib_ed_tags.length > 0 && !c.department.startsWith("EE")) {
        candidateCodes.add(c.code);
      }
    }

    const rankedCandidates = Array.from(candidateCodes)
      .filter((code) => !scheduledSet.has(code) && !existingValidSet.has(code) && !excludedSet.has(code))
      .map((code) => {
        const cat = getCatalogCourse(code);
        const tags = getApprovedRequirementTagsForCourse(code, spec);
        const coveredAreas = missingAreas.filter(
          (area) =>
            area.defaultPlaceholderCode === code ||
            tags.some((t) => areaIdByTagId[t.id] === area.id),
        );
        const coversWi =
          curLeEval.outstandingSummary.remainingTotalWiCount > 0 &&
          (cat?.is_writing_intensive || /\dW$/.test(code));
        const coversUpperWi =
          curLeEval.outstandingSummary.remainingUpperDivWiCount > 0 &&
          /\dW$/.test(code) &&
          Number(code.match(/\s(\d)/)?.[1] ?? 0) >= 3;
        const gpaBonus = cat?.grade_stats?.a_rate ? cat.grade_stats.a_rate * 8 : 0;
        const score =
          coveredAreas.length * 100 + (coversUpperWi ? 25 : coversWi ? 12 : 0) + gpaBonus;
        return { code, coveredAreas, coversWi, score };
      })
      .filter((item) => item.coveredAreas.length > 0)
      .sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));

    if (rankedCandidates.length === 0) break;

    let placedLe = false;
    for (const pick of rankedCandidates) {
      const reqList = pick.coveredAreas.map((a) => `Liberal Education: ${a.name}`);
      if (pick.coversWi) reqList.push("Writing Intensive");
      const why =
        pick.coveredAreas.length > 1
          ? `Satisfies multiple Liberal Education requirements in a single course: ${pick.coveredAreas.map((a) => a.name).join(" and ")}.`
          : `Satisfies outstanding Liberal Education requirement: ${pick.coveredAreas[0].name}.`;
      if (placeCourse(pick.code, why, reqList, 0, true)) {
        placedLe = true;
        break;
      }
    }

    if (!placedLe) {
      feasibilityNotes.push(
        `Could not fit remaining Liberal Education requirement(s) (${missingAreas.map((a) => a.name).join(", ")}) before ${prefs.targetGradTerm}.`,
      );
      break;
    }
  }

  // Final deterministic verification!
  const postEval = evaluateDegreeProgress(buildCombinedCourses(), prefs.catalogYear, {
    studentIsTransfer: prefs.studentIsTransfer,
  });
  const dedupedNotes = collectFeasibilityNotes(postEval, feasibilityNotes);
  const isFeasible = dedupedNotes.length === 0;

  // Balance credit loads evenly across regular (Fall/Spring) planning semesters
  // without violating prerequisites, seasonal offerings, locked terms, or max credits.
  const regularIndices = buckets
    .map((b, idx) => (b.season !== "Summer" ? idx : -1))
    .filter((idx) => idx >= 0);

  if (regularIndices.length >= 2) {
    const initiallyPrereqValid = new Map<string, boolean>();
    for (let k = 0; k < buckets.length; k++) {
      const prior = getCompletedBefore(k);
      const currentSet = new Set(buckets[k].codes);
      for (const code of buckets[k].codes) {
        const reason = buckets[k].reasons[code];
        const met =
          Boolean(reason?.isPlaceholder) ||
          arePrerequisitesMet(code, prior, currentSet).met;
        initiallyPrereqValid.set(code, met);
      }
    }

    const canKeepAllValidPrereqs = (movedCode: string): boolean => {
      for (let k = 0; k < buckets.length; k++) {
        const prior = getCompletedBefore(k);
        const currentSet = new Set(buckets[k].codes);
        for (const code of buckets[k].codes) {
          const reason = buckets[k].reasons[code];
          if (reason?.isPlaceholder) continue;
          const mustBeMet =
            code === movedCode || initiallyPrereqValid.get(code) === true;
          if (mustBeMet && !arePrerequisitesMet(code, prior, currentSet).met) {
            return false;
          }
        }
      }
      return true;
    };

    const getBucketCourseCredits = (code: string): number => {
      const cat = getCatalogCourse(code);
      return cat ? (cat.credits_min > 0 ? cat.credits_min : 3) : 3;
    };

    const requiredEeSet = new Set(
      spec.requiredEeCourses.requiredSlots.flatMap((g) => g.acceptedCodes),
    );
    const movePriorityWeight = (code: string, isPlaceholder?: boolean): number => {
      if (isPlaceholder) return 3;
      const cat = getCatalogCourse(code);
      if (!cat) return 2;
      if (!requiredEeSet.has(code)) return 1;
      return 0;
    };

    for (let step = 0; step < 64; step++) {
      let bestMove: {
        srcIdx: number;
        dstIdx: number;
        code: string;
        cr: number;
        gain: number;
        tieWeight: number;
      } | null = null;

      for (const srcIdx of regularIndices) {
        const srcBucket = buckets[srcIdx];
        for (const code of [...srcBucket.codes]) {
          const reason = srcBucket.reasons[code];
          if (!reason || reason.locked || reason.alreadyEnrolled) continue;

          const cr = getBucketCourseCredits(code);
          const cat = reason.isPlaceholder ? undefined : getCatalogCourse(code);

          for (const dstIdx of regularIndices) {
            if (dstIdx === srcIdx) continue;
            if (dstIdx < srcIdx && code === spec.technicalElectives.seniorDesignCourse) {
              continue;
            }
            const dstBucket = buckets[dstIdx];
            if (dstBucket.codes.includes(code)) continue;
            if (!reason.isPlaceholder && !isOfferedInSeason(cat, dstBucket.season)) {
              continue;
            }
            if (dstBucket.credits + cr > prefs.maxCreditsPerSemester) {
              continue;
            }

            // Strictly reduce sum of squared credit loads (variance) to avoid oscillation
            const gain = Number((srcBucket.credits - dstBucket.credits - cr).toFixed(2));
            if (gain <= 0.01) continue;

            const srcPos = srcBucket.codes.indexOf(code);
            srcBucket.codes.splice(srcPos, 1);
            delete srcBucket.reasons[code];
            dstBucket.codes.push(code);
            dstBucket.reasons[code] = reason;

            const valid = canKeepAllValidPrereqs(code);

            dstBucket.codes.pop();
            delete dstBucket.reasons[code];
            srcBucket.codes.splice(srcPos, 0, code);
            srcBucket.reasons[code] = reason;

            if (!valid) continue;

            const tieWeight = movePriorityWeight(code, reason.isPlaceholder);
            if (
              !bestMove ||
              gain > bestMove.gain + 0.01 ||
              (Math.abs(gain - bestMove.gain) <= 0.01 && tieWeight > bestMove.tieWeight)
            ) {
              bestMove = { srcIdx, dstIdx, code, cr, gain, tieWeight };
            }
          }
        }
      }

      if (!bestMove) break;

      const srcBucket = buckets[bestMove.srcIdx];
      const dstBucket = buckets[bestMove.dstIdx];
      const reason = srcBucket.reasons[bestMove.code];
      const pos = srcBucket.codes.indexOf(bestMove.code);
      srcBucket.codes.splice(pos, 1);
      delete srcBucket.reasons[bestMove.code];
      srcBucket.credits = Number((srcBucket.credits - bestMove.cr).toFixed(2));

      dstBucket.codes.push(bestMove.code);
      dstBucket.reasons[bestMove.code] = reason;
      dstBucket.credits = Number((dstBucket.credits + bestMove.cr).toFixed(2));
    }
  }

  // Format output semesters cleanly
  const semesters: PlannedSemester[] = buckets.map((b, idx) => {
    const prior = getCompletedBefore(idx);
    const currentSet = new Set(b.codes);
    return {
      term: b.term,
      season: b.season,
      year: b.year,
      totalCredits: Number(b.credits.toFixed(2)),
      courses: b.codes.map((code) => {
        const r = b.reasons[code];
        return buildCourseMeta(
          code,
          r.why,
          r.reqs,
          r.locked,
          prior,
          currentSet,
          r.isPlaceholder,
          r.alreadyEnrolled,
        );
      }),
    };
  });

  const totalPlannedCredits = Number(
    semesters.reduce((sum, s) => sum + s.totalCredits, 0).toFixed(2),
  );

  return {
    programCode: DEFAULT_PROGRAM_CODE,
    subplanId: null,
    strategy: prefs.strategy,
    catalogYear: spec.catalogYear,
    targetGradTerm: prefs.targetGradTerm,
    maxCreditsPerSemester: prefs.maxCreditsPerSemester,
    isFeasible,
    feasibilityNotes: dedupedNotes,
    semesters,
    totalPlannedCredits,
    prePlanEvaluation: preEval,
    postPlanEvaluation: postEval,
    generatedAt: prefs.generatedAt ?? "deterministic",
  };
}

/**
 * Generates a deterministic, constraint-verified semester-by-semester graduation plan.
 * Evaluates hard requirements first, orders prerequisites topologically across valid
 * offering semesters, respects credit caps and locks, and verifies the resulting plan
 * with the Degree Requirement Engine.
 */
export function generateGraduationPlan(
  existingCourses: StudentCourseInput[],
  prefs: PlannerPreferences,
): GeneratedGraduationPlan {
  const plan = generateRawGraduationPlan(existingCourses, prefs);
  return applyInterestConflictCheck(existingCourses, plan, prefs);
}

function collectFeasibilityNotes(
  postEval: DegreeEvaluationResult,
  initialNotes: string[],
): string[] {
  const notes = [...initialNotes];
  const postOut = postEval.outstandingSummary;
  if (postOut.missingRequiredCourses.length > 0) {
    notes.push(`Missing required courses: ${postOut.missingRequiredCourses.join(", ")}.`);
  }
  if (postOut.missingAdmissionGroups.length > 0) {
    notes.push(
      `Missing admission requirements: ${postOut.missingAdmissionGroups.map((g) => g.label).join(", ")}.`,
    );
  }
  if (postOut.missingFoundationalGroups.length > 0) {
    notes.push(
      `Missing foundational requirements: ${postOut.missingFoundationalGroups.map((g) => g.label).join(", ")}.`,
    );
  }
  if (postOut.missingFirstYearWriting) {
    notes.push("Missing First-Year Writing requirement (WRIT 1301 or WRIT 1401).");
  }
  if (postOut.missingUpperDivMajorWi) {
    notes.push("Missing Upper-Division Writing Intensive course within the EE major.");
  }
  if (postOut.missingLibEdAreas.length > 0) {
    notes.push(
      `Outstanding Liberal Education area(s): ${postOut.missingLibEdAreas.map((a) => a.name).join(", ")}.`,
    );
  }
  if (postOut.remainingLabCoursesNeeded > 0) {
    notes.push(`Still needs ${postOut.remainingLabCoursesNeeded} approved EE laboratory course(s).`);
  }
  if (postOut.remainingCoreEeCreditsNeeded > 0) {
    notes.push(`Still needs ${postOut.remainingCoreEeCreditsNeeded} more 4xxx/5xxx Core EE credits.`);
  }
  if (postOut.remainingTechElectiveCreditsNeeded > 0) {
    notes.push(
      `Still needs ${postOut.remainingTechElectiveCreditsNeeded} more Technical Elective credits.`,
    );
  }
  if (postOut.remainingBreadthAreasNeeded > 0 || postOut.needsDepthCourse) {
    notes.push(
      `Breadth & Depth incomplete: needs ${postOut.remainingBreadthAreasNeeded} more specialty area(s)${postOut.needsDepthCourse ? " and a 2-course depth area" : ""}.`,
    );
  }
  if (postOut.remainingMajorCreditsNeeded > 0) {
    notes.push(`Still needs ${postOut.remainingMajorCreditsNeeded} major credits to reach 104.`);
  }
  if (postOut.remainingTotalDegreeCreditsNeeded > 0) {
    notes.push(
      `Still needs ${postOut.remainingTotalDegreeCreditsNeeded} total degree credits to reach 124.`,
    );
  }
  return Array.from(new Set(notes));
}

export type MinimalPlanSemesterInput = {
  term: string;
  season: "Fall" | "Spring" | "Summer";
  year: number;
  courses: Array<{
    courseCode: string;
    title?: string;
    credits?: number;
    satisfiesRequirements?: string[];
    whyRecommended?: string;
    locked?: boolean;
    isPlaceholder?: boolean;
    alreadyEnrolled?: boolean;
  }>;
};

/**
 * Deterministically re-evaluates an existing edited/custom semester layout against
 * current student coursework and degree rules without altering slot placements.
 */
export function recomputePlanWithSemesters(
  existingCourses: StudentCourseInput[],
  rawSemesters: MinimalPlanSemesterInput[],
  prefs: PlannerPreferences,
): GeneratedGraduationPlan {
  const syncedSemesters = ensureSummerSemestersPresent(rawSemesters, prefs);
  const { programCode, subplanId } = parseProgramSelectionKey(prefs.programCode);
  const resolvedSubplan = prefs.subplanId ?? subplanId;
  const parsedSec = prefs.secondaryProgramCode
    ? parseProgramSelectionKey(prefs.secondaryProgramCode)
    : null;
  const secondaryProgramCode =
    parsedSec && parsedSec.programCode !== programCode ? parsedSec.programCode : null;
  const resolvedSecondarySubplan = secondaryProgramCode
    ? prefs.secondarySubplanId !== undefined
      ? prefs.secondarySubplanId
      : parsedSec?.subplanId ?? null
    : null;
  const activePrograms = secondaryProgramCode
    ? [
        { programCode, subplanId: resolvedSubplan },
        { programCode: secondaryProgramCode, subplanId: resolvedSecondarySubplan },
      ]
    : [{ programCode, subplanId: resolvedSubplan }];
  const spec = getDegreeProgramSpec(prefs.catalogYear);
  const cseSpec = programCode !== DEFAULT_PROGRAM_CODE ? getCseProgramSpec(programCode) : undefined;
  const preEval = evaluateDegreeProgress(existingCourses, prefs.catalogYear, {
    studentIsTransfer: prefs.studentIsTransfer,
    programCode,
    subplanId: resolvedSubplan,
  });

  const existingByTerm = new Map<string, Map<string, StudentCourseInput>>();
  const existingPriorSet = new Set<string>();
  const existingAllSet = new Set<string>();
  const rawSemesterTerms = new Set(syncedSemesters.map((s) => s.term));

  for (const c of existingCourses) {
    if (c.status === "needs_review") continue;
    const normCode = normalizeCourseCode(c.course_code);
    existingAllSet.add(normCode);
    const parsed = c.term ? parseTermOrdinal(c.term) : null;
    const canonicalTerm = parsed ? `${parsed.season} ${parsed.year}` : null;

    if (c.status !== "completed" && canonicalTerm && rawSemesterTerms.has(canonicalTerm)) {
      if (!existingByTerm.has(canonicalTerm)) {
        existingByTerm.set(canonicalTerm, new Map());
      }
      existingByTerm.get(canonicalTerm)!.set(normCode, c);
    } else {
      existingPriorSet.add(normCode);
    }
  }

  // Deduplicate and sync each semester cleanly
  const seenFuture = new Set<string>();
  const intermediateSemesters: Array<{
    term: string;
    season: "Fall" | "Spring" | "Summer";
    year: number;
    items: Array<{
      courseCode: string;
      credits: number;
      reqs: string[];
      why: string;
      locked: boolean;
      isPlaceholder: boolean;
      alreadyEnrolled: boolean;
    }>;
  }> = [];

  for (const sem of syncedSemesters) {
    const items: (typeof intermediateSemesters)[number]["items"] = [];
    const enrolledInTerm = existingByTerm.get(sem.term);

    // Ensure enrolled/planned courses in existingCourses for this term appear cleanly first
    if (enrolledInTerm) {
      for (const [normCode, ec] of enrolledInTerm.entries()) {
        if (seenFuture.has(normCode)) continue;
        seenFuture.add(normCode);
        const cat = getCatalogCourse(normCode);
        const cr =
          Number(ec.credits) > 0
            ? Number(ec.credits)
            : cat?.credits_min && cat.credits_min > 0
              ? cat.credits_min
              : 3;
        const tags = secondaryProgramCode
          ? getCombinedRequirementTagsForPrograms(normCode, activePrograms, prefs.catalogYear).map(
              (t) => t.label,
            )
          : cseSpec
            ? getApprovedRequirementTagsForProgram(
                normCode,
                programCode,
                prefs.catalogYear,
                resolvedSubplan,
              ).map((t) => t.label)
            : getApprovedRequirementTagsForCourse(normCode, spec).map((t) => t.label);
        const reqs =
          tags.length > 0
            ? tags
            : ec.applied_requirements && ec.applied_requirements.length > 0
              ? ec.applied_requirements
              : ["Program Coursework"];
        items.push({
          courseCode: normCode,
          credits: cr,
          reqs,
          why:
            ec.status === "in_progress"
              ? "Registered / in progress for this upcoming semester from your APAS report."
              : "Included from your planned course list.",
          locked: true,
          isPlaceholder: false,
          alreadyEnrolled: true,
        });
      }
    }

    // Preserve user-planned / solver-recommended non-enrolled items in their exact spots
    for (const c of sem.courses) {
      const normCode = normalizeCourseCode(c.courseCode);
      if (c.alreadyEnrolled || enrolledInTerm?.has(normCode)) continue;
      if (existingAllSet.has(normCode) || seenFuture.has(normCode)) continue;
      seenFuture.add(normCode);
      const cat = getCatalogCourse(normCode);
      const cr =
        cat?.credits_min && cat.credits_min > 0
          ? cat.credits_min
          : c.credits && c.credits > 0
            ? c.credits
            : 3;
      const tags = secondaryProgramCode
        ? getCombinedRequirementTagsForPrograms(normCode, activePrograms, prefs.catalogYear).map(
            (t) => t.label,
          )
        : cseSpec
          ? getApprovedRequirementTagsForProgram(
              normCode,
              programCode,
              prefs.catalogYear,
              resolvedSubplan,
            ).map((t) => t.label)
          : getApprovedRequirementTagsForCourse(normCode, spec).map((t) => t.label);
      const reqs =
        secondaryProgramCode && !c.isPlaceholder && tags.length > 0
          ? tags
          : c.satisfiesRequirements && c.satisfiesRequirements.length > 0
            ? c.satisfiesRequirements
            : tags.length > 0
              ? tags
              : ["Degree Elective"];
      items.push({
        courseCode: normCode,
        credits: cr,
        reqs,
        why: c.whyRecommended ?? "Scheduled in your graduation plan.",
        locked: Boolean(c.locked),
        isPlaceholder: Boolean(c.isPlaceholder),
        alreadyEnrolled: false,
      });
    }

    intermediateSemesters.push({
      term: sem.term,
      season: sem.season,
      year: sem.year,
      items,
    });
  }

  // Evaluate combined coursework + custom planned items
  const combinedCourses: StudentCourseInput[] = [...existingCourses];
  for (const sem of intermediateSemesters) {
    for (const item of sem.items) {
      if (item.alreadyEnrolled) continue;
      const cat = getCatalogCourse(item.courseCode);
      combinedCourses.push({
        course_code: item.courseCode,
        title: cat?.title ?? item.courseCode,
        credits: item.credits,
        grade: null,
        term: sem.term,
        status: "planned",
        credit_source: "institutional",
        applied_requirements: item.reqs,
      });
    }
  }

  const postEval = evaluateDegreeProgress(combinedCourses, prefs.catalogYear, {
    studentIsTransfer: prefs.studentIsTransfer,
    programCode,
    subplanId: resolvedSubplan,
  });
  const secondaryPostEval = secondaryProgramCode
    ? evaluateDegreeProgress(combinedCourses, prefs.catalogYear, {
        studentIsTransfer: prefs.studentIsTransfer,
        programCode: secondaryProgramCode,
        subplanId: resolvedSecondarySubplan,
      })
    : null;

  const extraNotes: string[] = [];
  const prior = new Set(existingPriorSet);
  const semesters: PlannedSemester[] = intermediateSemesters.map((sem) => {
    const currentSet = new Set(sem.items.map((i) => i.courseCode));
    const totalCredits = Number(sem.items.reduce((s, i) => s + i.credits, 0).toFixed(2));
    const hasCustomPlanned = sem.items.some((i) => !i.alreadyEnrolled);
    if (hasCustomPlanned && totalCredits > prefs.maxCreditsPerSemester) {
      extraNotes.push(
        `${sem.term} totals ${totalCredits} credits, exceeding your ${prefs.maxCreditsPerSemester}-credit limit.`,
      );
    }
    const formatted: PlannedSemester = {
      term: sem.term,
      season: sem.season,
      year: sem.year,
      totalCredits,
      courses: sem.items.map((i) =>
        buildCourseMeta(
          i.courseCode,
          i.why,
          i.reqs,
          i.locked,
          prior,
          currentSet,
          i.isPlaceholder,
          i.alreadyEnrolled,
        ),
      ),
    };
    for (const i of sem.items) prior.add(i.courseCode);
    return formatted;
  });

  const dedupedNotes =
    secondaryProgramCode && secondaryPostEval
      ? collectCombinedFeasibilityNotes(
          postEval,
          secondaryPostEval,
          programCode,
          secondaryProgramCode,
          extraNotes,
        )
      : cseSpec
        ? collectCseFeasibilityNotes(postEval, cseSpec, extraNotes)
        : collectFeasibilityNotes(postEval, extraNotes);
  const totalPlannedCredits = Number(
    semesters.reduce((sum, s) => sum + s.totalCredits, 0).toFixed(2),
  );

  const resultPlan: GeneratedGraduationPlan = {
    programCode,
    subplanId: resolvedSubplan,
    ...(secondaryProgramCode
      ? {
          secondaryProgramCode,
          secondarySubplanId: resolvedSecondarySubplan,
        }
      : {}),
    strategy: prefs.strategy,
    catalogYear: spec.catalogYear,
    targetGradTerm: prefs.targetGradTerm,
    maxCreditsPerSemester: prefs.maxCreditsPerSemester,
    isFeasible: dedupedNotes.length === 0,
    feasibilityNotes: dedupedNotes,
    semesters,
    totalPlannedCredits,
    prePlanEvaluation: preEval,
    postPlanEvaluation: postEval,
    ...(secondaryPostEval ? { secondaryPostPlanEvaluation: secondaryPostEval } : {}),
    generatedAt: prefs.generatedAt ?? "deterministic",
  };
  return applyInterestConflictCheck(existingCourses, resultPlan, prefs);
}

/**
 * Removes an excluded course directly from the plan without repopulating its slot.
 */
export function excludeCourseFromPlan(
  existingCourses: StudentCourseInput[],
  currentSemesters: MinimalPlanSemesterInput[],
  courseCode: string,
  prefs: PlannerPreferences,
): {
  plan: GeneratedGraduationPlan;
  excludedCourses: string[];
  lockedAssignments: Record<string, string>;
} {
  const normExclude = normalizeCourseCode(courseCode);
  const updatedSemesters = currentSemesters.map((sem) => ({
    ...sem,
    courses: sem.courses.filter(
      (c) => c.alreadyEnrolled || normalizeCourseCode(c.courseCode) !== normExclude,
    ),
  }));

  const excludedCourses = Array.from(
    new Set([...prefs.excludedCourses.map(normalizeCourseCode), normExclude]),
  );
  const lockedAssignments = { ...prefs.lockedAssignments };
  delete lockedAssignments[normExclude];

  const plan = recomputePlanWithSemesters(existingCourses, updatedSemesters, {
    ...prefs,
    excludedCourses,
    lockedAssignments,
  });

  return { plan, excludedCourses, lockedAssignments };
}

/**
 * Swaps a non-enrolled planned course inside its semester spot with a chosen
 * replacement course, locking the replacement into that semester.
 */
export function replaceCourseInPlan(
  existingCourses: StudentCourseInput[],
  currentSemesters: MinimalPlanSemesterInput[],
  oldCourseCode: string,
  newCourseCode: string,
  term: string,
  prefs: PlannerPreferences,
): {
  plan: GeneratedGraduationPlan;
  excludedCourses: string[];
  lockedAssignments: Record<string, string>;
} {
  const normOld = normalizeCourseCode(oldCourseCode);
  const normNew = normalizeCourseCode(newCourseCode);
  const spec = getDegreeProgramSpec(prefs.catalogYear);
  const { programCode, subplanId } = parseProgramSelectionKey(prefs.programCode);
  const cat = getCatalogCourse(normNew);
  const tags = (
    programCode !== DEFAULT_PROGRAM_CODE
      ? getApprovedRequirementTagsForProgram(
          normNew,
          programCode,
          prefs.catalogYear,
          prefs.subplanId ?? subplanId,
        )
      : getApprovedRequirementTagsForCourse(normNew, spec)
  ).map((t) => t.label);
  const reqs = tags.length > 0 ? tags : ["Degree Elective"];
  const why = `Selected by you to replace ${normOld} in ${term}.`;

  const updatedSemesters = currentSemesters.map((sem) => {
    if (sem.term !== term) {
      // Avoid duplicate if newCourse was planned in a later semester
      return {
        ...sem,
        courses: sem.courses.filter(
          (c) => c.alreadyEnrolled || normalizeCourseCode(c.courseCode) !== normNew,
        ),
      };
    }
    return {
      ...sem,
      courses: sem.courses.map((c) => {
        if (c.alreadyEnrolled || normalizeCourseCode(c.courseCode) !== normOld) {
          return c;
        }
        return {
          courseCode: normNew,
          title: cat?.title ?? normNew,
          credits: cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 3,
          satisfiesRequirements: reqs,
          whyRecommended: why,
          locked: true,
          isPlaceholder: false,
          alreadyEnrolled: false,
        };
      }),
    };
  });

  const excludedCourses = prefs.excludedCourses
    .map(normalizeCourseCode)
    .filter((c) => c !== normNew);
  const lockedAssignments = { ...prefs.lockedAssignments };
  delete lockedAssignments[normOld];
  lockedAssignments[normNew] = term;

  const plan = recomputePlanWithSemesters(existingCourses, updatedSemesters, {
    ...prefs,
    excludedCourses,
    lockedAssignments,
  });

  return { plan, excludedCourses, lockedAssignments };
}

/**
 * Adds (or moves) any chosen course cleanly into `term` with `locked: true`
 * while keeping previously emptied/excluded spots undisturbed.
 */
export function addCourseToPlan(
  existingCourses: StudentCourseInput[],
  currentSemesters: MinimalPlanSemesterInput[],
  courseCode: string,
  term: string,
  prefs: PlannerPreferences,
): {
  plan: GeneratedGraduationPlan;
  excludedCourses: string[];
  lockedAssignments: Record<string, string>;
} {
  const normCode = normalizeCourseCode(courseCode);
  const parsedTerm = parseTermOrdinal(term);
  const spec = getDegreeProgramSpec(prefs.catalogYear);
  const { programCode, subplanId } = parseProgramSelectionKey(prefs.programCode);
  const cat = getCatalogCourse(normCode);
  const tags = (
    programCode !== DEFAULT_PROGRAM_CODE
      ? getApprovedRequirementTagsForProgram(
          normCode,
          programCode,
          prefs.catalogYear,
          prefs.subplanId ?? subplanId,
        )
      : getApprovedRequirementTagsForCourse(normCode, spec)
  ).map((t) => t.label);
  const reqs = tags.length > 0 ? tags : ["Degree Elective"];
  const why = `Added by you to ${term}.`;

  let hasTargetTerm = currentSemesters.some((s) => s.term === term);
  const updatedSemesters: MinimalPlanSemesterInput[] = currentSemesters.map((sem) => {
    const withoutCode = sem.courses.filter(
      (c) => c.alreadyEnrolled || normalizeCourseCode(c.courseCode) !== normCode,
    );
    if (sem.term !== term) {
      return { ...sem, courses: withoutCode };
    }
    hasTargetTerm = true;
    return {
      ...sem,
      courses: [
        ...withoutCode,
        {
          courseCode: normCode,
          title: cat?.title ?? normCode,
          credits: cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 3,
          satisfiesRequirements: reqs,
          whyRecommended: why,
          locked: true,
          isPlaceholder: false,
          alreadyEnrolled: false,
        },
      ],
    };
  });

  if (!hasTargetTerm && parsedTerm) {
    updatedSemesters.push({
      term,
      season: parsedTerm.season,
      year: parsedTerm.year,
      courses: [
        {
          courseCode: normCode,
          title: cat?.title ?? normCode,
          credits: cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 3,
          satisfiesRequirements: reqs,
          whyRecommended: why,
          locked: true,
          isPlaceholder: false,
          alreadyEnrolled: false,
        },
      ],
    });
    updatedSemesters.sort(
      (a, b) => (parseTermOrdinal(a.term)?.order ?? 0) - (parseTermOrdinal(b.term)?.order ?? 0),
    );
  }

  const excludedCourses = prefs.excludedCourses
    .map(normalizeCourseCode)
    .filter((c) => c !== normCode);
  const lockedAssignments = { ...prefs.lockedAssignments, [normCode]: term };

  const plan = recomputePlanWithSemesters(existingCourses, updatedSemesters, {
    ...prefs,
    excludedCourses,
    lockedAssignments,
  });

  return { plan, excludedCourses, lockedAssignments };
}

/**
 * Bulk-locks or unlocks all non-enrolled planned courses currently placed
 * in the plan while preserving every semester and emptied spot cleanly.
 */
export function setPlanCoursesLockState(
  existingCourses: StudentCourseInput[],
  currentSemesters: MinimalPlanSemesterInput[],
  lockAll: boolean,
  prefs: PlannerPreferences,
  targetTerm?: string,
): {
  plan: GeneratedGraduationPlan;
  lockedAssignments: Record<string, string>;
} {
  const lockedAssignments: Record<string, string> = {};
  const updatedSemesters: MinimalPlanSemesterInput[] = currentSemesters.map((sem) => {
    const applyToThisSemester = !targetTerm || sem.term === targetTerm;
    return {
      ...sem,
      courses: sem.courses.map((c) => {
        if (c.alreadyEnrolled) return c;
        const norm = normalizeCourseCode(c.courseCode);
        if (!applyToThisSemester) {
          if (c.locked) {
            lockedAssignments[norm] = sem.term;
          }
          return c;
        }
        if (lockAll) {
          lockedAssignments[norm] = sem.term;
        }
        return {
          ...c,
          locked: lockAll,
          whyRecommended: lockAll
            ? `Locked into ${sem.term} by your plan edit.`
            : c.whyRecommended,
        };
      }),
    };
  });

  const plan = recomputePlanWithSemesters(existingCourses, updatedSemesters, {
    ...prefs,
    lockedAssignments,
  });

  return { plan, lockedAssignments };
}

function ensureSummerSemestersPresent(
  semesters: MinimalPlanSemesterInput[],
  prefs: PlannerPreferences,
): MinimalPlanSemesterInput[] {
  if (semesters.length === 0) return semesters;
  let maxTerm = prefs.targetGradTerm;
  let maxOrd = parseTermOrdinal(prefs.targetGradTerm)?.order ?? 0;
  for (const sem of semesters) {
    const ord = parseTermOrdinal(sem.term)?.order ?? 0;
    if (ord > maxOrd) {
      maxOrd = ord;
      maxTerm = sem.term;
    }
  }
  const fullSeq = generateSemesterSequence(
    prefs.startAfterTerm ?? null,
    maxTerm,
    prefs.referenceDate ?? new Date(),
  );
  const byTerm = new Map(semesters.map((s) => [s.term, s]));
  for (const slot of fullSeq) {
    if (!byTerm.has(slot.term)) {
      byTerm.set(slot.term, {
        term: slot.term,
        season: slot.season,
        year: slot.year,
        courses: [],
      });
    }
  }
  return Array.from(byTerm.values()).sort(
    (a, b) => (parseTermOrdinal(a.term)?.order ?? 0) - (parseTermOrdinal(b.term)?.order ?? 0),
  );
}

/**
 * Resolves the active plan shown on /plan and /dashboard: uses the saved custom/edited
 * semesters when valid and up to date with the current academic calendar, or generates fresh.
 */
export function resolveStudentPlan(
  existingCourses: StudentCourseInput[],
  savedPlan: {
    target_grad_term?: string | null;
    semesters?: unknown;
  } | null,
  prefs: PlannerPreferences,
): GeneratedGraduationPlan {
  const refDate = prefs.referenceDate ?? new Date();
  const rawSemesters = Array.isArray(savedPlan?.semesters)
    ? (savedPlan.semesters as MinimalPlanSemesterInput[])
    : [];

  if (
    rawSemesters.length > 0 &&
    savedPlan?.target_grad_term === prefs.targetGradTerm
  ) {
    const firstOrd = parseTermOrdinal(rawSemesters[0]?.term ?? "")?.order ?? 0;
    const nextUpcomingOrd = parseTermOrdinal(getNextPlanningTerm(refDate))?.order ?? 0;
    if (firstOrd > 0 && firstOrd === nextUpcomingOrd) {
      return recomputePlanWithSemesters(
        existingCourses,
        ensureSummerSemestersPresent(rawSemesters, prefs),
        prefs,
      );
    }
  }

  return generateGraduationPlan(existingCourses, prefs);
}

/**
 * Extracts non-enrolled courses explicitly locked in the student's active
 * graduation plan so Degree Requirements can show earned, in-progress, locked,
 * and remaining requirements together.
 */
export function getLockedPlannedCourseInputs(
  existingCourses: StudentCourseInput[],
  savedPlan: {
    locked_assignments?: Record<string, string> | null;
    semesters?: unknown;
  } | null,
  catalogYear?: string | null,
  programCodeOrKey?: string | null,
  secondaryProgramKey?: string | null,
): StudentCourseInput[] {
  if (!savedPlan) return [];
  const spec = getDegreeProgramSpec(catalogYear);
  const { programCode, subplanId } = parseProgramSelectionKey(programCodeOrKey);
  const parsedSec = secondaryProgramKey
    ? parseProgramSelectionKey(secondaryProgramKey)
    : null;
  const secondaryProgramCode =
    parsedSec && parsedSec.programCode !== programCode ? parsedSec.programCode : null;
  const secondarySubplanId = parsedSec?.subplanId ?? null;
  const existingSet = new Set(
    existingCourses
      .filter((c) => c.status !== "needs_review")
      .map((c) => normalizeCourseCode(c.course_code)),
  );

  const lockedMap = new Map<string, string>();
  const rawSemesters = Array.isArray(savedPlan.semesters)
    ? (savedPlan.semesters as MinimalPlanSemesterInput[])
    : [];

  for (const sem of rawSemesters) {
    for (const c of sem.courses ?? []) {
      if (c.locked && !c.alreadyEnrolled) {
        const norm = normalizeCourseCode(c.courseCode);
        if (!existingSet.has(norm) && !lockedMap.has(norm)) {
          lockedMap.set(norm, sem.term);
        }
      }
    }
  }

  for (const [rawCode, term] of Object.entries(savedPlan.locked_assignments ?? {})) {
    const norm = normalizeCourseCode(rawCode);
    if (!existingSet.has(norm) && !lockedMap.has(norm)) {
      lockedMap.set(norm, term);
    }
  }

  const out: StudentCourseInput[] = [];
  for (const [code, term] of lockedMap.entries()) {
    const cat = getCatalogCourse(code);
    const credits = cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 3;
    const tags = (
      secondaryProgramCode
        ? getCombinedRequirementTagsForPrograms(
            code,
            [
              { programCode, subplanId },
              { programCode: secondaryProgramCode, subplanId: secondarySubplanId },
            ],
            catalogYear ?? undefined,
          )
        : programCode !== DEFAULT_PROGRAM_CODE
          ? getApprovedRequirementTagsForProgram(code, programCode, catalogYear ?? undefined, subplanId)
          : getApprovedRequirementTagsForCourse(code, spec)
    ).map((t) => t.label);
    out.push({
      course_code: code,
      title: cat?.title ?? code,
      credits,
      grade: null,
      term,
      status: "planned",
      credit_source: "institutional",
      applied_requirements: tags.length > 0 ? tags : ["Degree Elective"],
    });
  }

  return out;
}
