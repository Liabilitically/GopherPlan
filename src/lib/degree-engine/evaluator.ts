import {
  doesCourseMatchLibEdArea,
  extractCourseLevel,
  getCatalogCourse,
  normalizeCourseCode,
} from "@/lib/catalog";
import {
  getDegreeProgramSpec,
  type DegreeProgramCatalogSpec,
} from "@/data/umn-ee-catalog-rules";
import { DEFAULT_PROGRAM_CODE, parseProgramSelectionKey } from "@/data/cse-majors";
import { evaluateCseProgramProgress } from "@/lib/degree-engine/cse-evaluator";

export interface StudentCourseInput {
  course_code: string;
  title?: string;
  credits: number;
  grade?: string | null;
  term?: string;
  status: "completed" | "in_progress" | "planned" | "needs_review";
  credit_source: "institutional" | "transfer" | "ap_exam" | "manual";
  applied_requirements?: string[];
}

export type EvalStatus = "complete" | "in_progress" | "partial" | "incomplete";

export interface EvaluatedRequirementNode {
  id: string;
  title: string;
  category:
    | "university"
    | "liberal_education"
    | "admission"
    | "foundational"
    | "required_ee"
    | "tech_electives"
    | "breadth_depth";
  status: EvalStatus;
  earnedCredits: number;
  inProgressCredits: number;
  requiredCredits: number | null;
  remainingCredits: number;
  earnedCount: number;
  inProgressCount: number;
  requiredCount: number | null;
  remainingCount: number;
  satisfiedBy: Array<{
    course_code: string;
    title: string;
    credits: number;
    rawCredits?: number;
    status: "completed" | "in_progress" | "planned";
    term?: string;
    grade?: string | null;
  }>;
  eligibleOptions: string[];
  notes: string[];
  sourceUrl: string;
  isOptional?: boolean;
  children?: EvaluatedRequirementNode[];
}

export interface MissingLibEdArea {
  id: string;
  name: string;
  defaultPlaceholderCode: string;
  acceptedAreaIds?: string[];
}

export function evaluateLiberalEducationAreas(
  activeList: StudentCourseInput[],
  liberalEducation: DegreeProgramCatalogSpec["liberalEducation"],
  toItem: (c: StudentCourseInput) => EvaluatedRequirementNode["satisfiedBy"][number],
  options: {
    titlePrefix?: boolean;
    matchHistPrefix?: boolean;
    getEligibleOptions?: (area: {
      id: string;
      name: string;
      defaultPlaceholderCode: string;
    }) => string[];
  } = {},
): {
  libEdChildren: EvaluatedRequirementNode[];
  missingLibEdAreas: MissingLibEdArea[];
  satisfiedAreaCount: number;
  inProgressAreaCount: number;
  requiredAreaCount: number;
  designatedThemesNote: string;
} {
  const libEdChildren: EvaluatedRequirementNode[] = [];
  const missingLibEdAreas: MissingLibEdArea[] = [];

  for (const area of liberalEducation.diversifiedCore) {
    const matched = activeList.filter((c) =>
      doesCourseMatchLibEdArea(area.id, c, { matchHistPrefix: options.matchHistPrefix }),
    );
    if (matched.length === 0) {
      missingLibEdAreas.push({
        id: area.id,
        name: area.name,
        defaultPlaceholderCode: area.defaultPlaceholderCode,
        acceptedAreaIds: [area.id],
      });
    }
    libEdChildren.push({
      id: area.id,
      title: options.titlePrefix ? `Core: ${area.name}` : area.name,
      category: "liberal_education",
      status:
        matched.length === 0
          ? "incomplete"
          : matched.some((m) => m.status === "completed")
            ? "complete"
            : "in_progress",
      earnedCredits: matched.filter((m) => m.status === "completed").reduce((s, m) => s + m.credits, 0),
      inProgressCredits: matched.filter((m) => m.status !== "completed").reduce((s, m) => s + m.credits, 0),
      requiredCredits: null,
      remainingCredits: 0,
      earnedCount: matched.filter((m) => m.status === "completed").length,
      inProgressCount: matched.filter((m) => m.status !== "completed").length,
      requiredCount: 1,
      remainingCount: matched.length === 0 ? 1 : 0,
      satisfiedBy: matched.map(toItem),
      eligibleOptions: options.getEligibleOptions
        ? options.getEligibleOptions(area)
        : [area.defaultPlaceholderCode],
      notes: [],
      sourceUrl: liberalEducation.sourceUrl,
    });
  }

  const themeMatches = liberalEducation.designatedThemes.map((area) => ({
    area,
    matched: activeList.filter((c) =>
      doesCourseMatchLibEdArea(area.id, c, { matchHistPrefix: options.matchHistPrefix }),
    ),
  }));

  const themesRequiredTotal =
    liberalEducation.designatedThemesRequiredCount ?? liberalEducation.designatedThemes.length;
  const requiredThemes = themeMatches.filter((t) => t.area.required);
  const electiveThemes = themeMatches.filter((t) => !t.area.required);
  const electivesRequiredCount = Math.max(0, themesRequiredTotal - requiredThemes.length);
  const uncoveredElectives = electiveThemes.filter((t) => t.matched.length === 0);
  const coveredElectiveCount = electiveThemes.length - uncoveredElectives.length;
  const neededElectiveCount = Math.max(0, electivesRequiredCount - coveredElectiveCount);

  for (const reqTheme of requiredThemes) {
    if (reqTheme.matched.length === 0) {
      missingLibEdAreas.push({
        id: reqTheme.area.id,
        name: reqTheme.area.name,
        defaultPlaceholderCode: reqTheme.area.defaultPlaceholderCode,
        acceptedAreaIds: [reqTheme.area.id],
      });
    }
  }

  for (let i = 0; i < neededElectiveCount && i < uncoveredElectives.length; i++) {
    const slot = uncoveredElectives[i].area;
    missingLibEdAreas.push({
      id: slot.id,
      name:
        neededElectiveCount === 1
          ? `Designated Theme (${uncoveredElectives.map((t) => t.area.name).join(" or ")})`
          : slot.name,
      defaultPlaceholderCode: slot.defaultPlaceholderCode,
      acceptedAreaIds: uncoveredElectives.map((t) => t.area.id),
    });
  }

  for (const { area, matched } of themeMatches) {
    const waived = !area.required && matched.length === 0 && neededElectiveCount === 0;
    libEdChildren.push({
      id: area.id,
      title: options.titlePrefix ? `Theme: ${area.name}` : area.name,
      category: "liberal_education",
      status:
        matched.length > 0
          ? matched.some((m) => m.status === "completed")
            ? "complete"
            : "in_progress"
          : waived
            ? "complete"
            : "incomplete",
      earnedCredits: matched.filter((m) => m.status === "completed").reduce((s, m) => s + m.credits, 0),
      inProgressCredits: matched.filter((m) => m.status !== "completed").reduce((s, m) => s + m.credits, 0),
      requiredCredits: null,
      remainingCredits: 0,
      earnedCount: matched.filter((m) => m.status === "completed").length,
      inProgressCount: matched.filter((m) => m.status !== "completed").length,
      requiredCount: waived ? null : 1,
      remainingCount: matched.length > 0 || waived ? 0 : 1,
      satisfiedBy: matched.map(toItem),
      eligibleOptions: options.getEligibleOptions
        ? options.getEligibleOptions(area)
        : [area.defaultPlaceholderCode],
      notes: waived
        ? [
            "Waived: 4 of 5 Designated Themes (including Race, Power, and Justice) are already satisfied.",
          ]
        : [],
      sourceUrl: liberalEducation.sourceUrl,
      isOptional: waived,
    });
  }

  const coveredThemeTotal = themeMatches.filter((t) => t.matched.length > 0).length;
  const satisfiedAreaCount = libEdChildren.filter(
    (c) => c.satisfiedBy.length > 0 && c.status === "complete",
  ).length;
  const inProgressAreaCount = libEdChildren.filter(
    (c) => c.satisfiedBy.length > 0 && c.status === "in_progress",
  ).length;
  const requiredAreaCount = liberalEducation.diversifiedCore.length + themesRequiredTotal;
  const designatedThemesNote =
    requiredThemes.length > 0
      ? `Designated Themes: ${Math.min(themesRequiredTotal, coveredThemeTotal)}/${themesRequiredTotal} covered (Race, Power, and Justice required + any ${electivesRequiredCount} of ${electiveThemes.length} other themes).`
      : `Designated Themes: ${Math.min(themesRequiredTotal, coveredThemeTotal)}/${themesRequiredTotal} covered.`;

  return {
    libEdChildren,
    missingLibEdAreas,
    satisfiedAreaCount,
    inProgressAreaCount,
    requiredAreaCount,
    designatedThemesNote,
  };
}

export interface DegreeEvaluationResult {
  programCode: string;
  programName: string;
  catalogYear: string;
  sourceUrl: string;
  overallStatus: EvalStatus;
  totalDegreeCredits: {
    earned: number;
    inProgress: number;
    required: number;
    remaining: number;
  };
  majorCredits: {
    earned: number;
    inProgress: number;
    required: number;
    remaining: number;
  };
  upperDivisionMajorCredits: {
    earned: number;
    inProgress: number;
    required: number;
    remaining: number;
  };
  umnCampusCredits: {
    earned: number;
    inProgress: number;
    required: number;
    remaining: number;
  };
  sGradeCreditsUsed: number;
  maxSGradeCredits: number;
  categories: EvaluatedRequirementNode[];
  outstandingSummary: {
    missingRequiredCourses: string[];
    missingAdmissionGroups: Array<{ id: string; label: string; options: string[][] }>;
    missingFoundationalGroups: Array<{ id: string; label: string; options: string[][] }>;
    missingFirstYearExperience: boolean;
    missingFirstYearWriting: boolean;
    needsSeniorDesign: boolean;
    remainingLabCoursesNeeded: number;
    honorsProjectActive: boolean;
    remainingCoreEeCreditsNeeded: number;
    remainingTechElectiveCreditsNeeded: number;
    remainingAdditionalTechElectiveCap: number;
    remainingBreadthAreasNeeded: number;
    needsDepthCourse: boolean;
    breadthAreaCounts: Record<string, string[]>;
    remainingMajorCreditsNeeded: number;
    remainingTotalDegreeCreditsNeeded: number;
    remainingUpperDivMajorCreditsNeeded: number;
    missingUpperDivMajorWi: boolean;
    remainingUpperDivWiCount: number;
    remainingTotalWiCount: number;
    missingLibEdAreas: MissingLibEdArea[];
  };
  ambiguousCourses: StudentCourseInput[];
  unappliedMajorElectives: Record<string, string>;
}

const PASSING_GRADES = new Set([
  "A",
  "A-",
  "B+",
  "B",
  "B-",
  "C+",
  "C",
  "C-",
  "D+",
  "D",
  "S",
  "P",
  "CR",
  "T1",
  "T2",
  "T3",
  "T4",
  "T5",
  "TR",
  "TA",
  "TB",
  "TC",
]);

const MAJOR_PASSING_GRADES = new Set([
  "A",
  "A-",
  "B+",
  "B",
  "B-",
  "C+",
  "C",
  "C-",
  "T1",
  "T2",
  "T3",
  "T4",
  "T5",
  "TR",
  "TA",
  "TB",
  "TC",
]);

const SN_ONLY_MAJOR_COURSES = new Set(["CSE 1001", "EE 4981H", "EE 4982V"]);

function isPassingOverall(c: StudentCourseInput): boolean {
  if (c.status === "needs_review") return false;
  if (c.status === "in_progress" || c.status === "planned") return true;
  if (!c.grade) return true;
  const g = c.grade.trim().toUpperCase();
  if (/^T[0-9A-Z]*$/.test(g)) return true;
  return PASSING_GRADES.has(g);
}

function isPassingMajor(c: StudentCourseInput): boolean {
  if (!isPassingOverall(c)) return false;
  if (c.status === "in_progress" || c.status === "planned") return true;
  if (!c.grade) return true;
  const g = c.grade.trim().toUpperCase();
  if (/^T[0-9A-Z]*$/.test(g)) return true;
  if (g === "S" && SN_ONLY_MAJOR_COURSES.has(normalizeCourseCode(c.course_code))) {
    return true;
  }
  return MAJOR_PASSING_GRADES.has(g);
}

function deriveStatus(
  earned: number,
  inProgress: number,
  required: number,
): EvalStatus {
  if (required <= 0) return "complete";
  if (earned >= required) return "complete";
  if (earned + inProgress >= required) return "in_progress";
  if (earned > 0 || inProgress > 0) return "partial";
  return "incomplete";
}

/**
 * Deterministically evaluates a student's completed and in-progress courses
 * against official catalog-year degree rules. Never lets AI decide degree completion.
 */
export function evaluateDegreeProgress(
  inputCourses: StudentCourseInput[],
  catalogYear?: string | null,
  options?: {
    studentIsTransfer?: boolean;
    breadthOverrides?: Record<string, string>;
    programCode?: string | null;
    subplanId?: string | null;
  },
): DegreeEvaluationResult {
  if (options?.programCode) {
    const { programCode, subplanId } = parseProgramSelectionKey(options.programCode);
    if (programCode !== DEFAULT_PROGRAM_CODE) {
      return evaluateCseProgramProgress(inputCourses, programCode, catalogYear, {
        studentIsTransfer: options.studentIsTransfer,
        subplanId: options.subplanId ?? subplanId,
      });
    }
  }
  const spec: DegreeProgramCatalogSpec = getDegreeProgramSpec(catalogYear);
  const ambiguousCourses = inputCourses.filter((c) => c.status === "needs_review");

  // Deduplicate active passing/in-progress courses by normalized code (prefer completed over IP if repeated)
  const activeByCode = new Map<string, StudentCourseInput>();
  for (const raw of inputCourses) {
    if (!isPassingOverall(raw)) continue;
    const rawNorm = normalizeCourseCode(raw.course_code);
    const code = rawNorm === "EE 4161" ? "EE 4161W" : rawNorm;
    const normalized: StudentCourseInput = {
      ...raw,
      course_code: code,
      title: raw.title ?? getCatalogCourse(code)?.title ?? code,
    };
    const prev = activeByCode.get(code);
    if (!prev || (prev.status !== "completed" && normalized.status === "completed")) {
      activeByCode.set(code, normalized);
    }
  }

  const activeList = Array.from(activeByCode.values());
  const majorValidMap = new Map<string, StudentCourseInput>();
  for (const c of activeList) {
    if (isPassingMajor(c)) {
      majorValidMap.set(c.course_code, c);
    }
  }

  const toItem = (c: StudentCourseInput) => ({
    course_code: c.course_code,
    title: c.title ?? c.course_code,
    credits: c.credits,
    status: (c.status === "needs_review" ? "planned" : c.status) as
      | "completed"
      | "in_progress"
      | "planned",
    term: c.term,
    grade: c.grade,
  });

  // 1. University Totals
  const earnedDegreeCredits = Number(
    activeList
      .filter((c) => c.status === "completed")
      .reduce((s, c) => s + c.credits, 0)
      .toFixed(2),
  );
  const ipDegreeCredits = Number(
    activeList
      .filter((c) => c.status !== "completed")
      .reduce((s, c) => s + c.credits, 0)
      .toFixed(2),
  );

  const umnEarned = Number(
    activeList
      .filter((c) => c.status === "completed" && c.credit_source === "institutional")
      .reduce((s, c) => s + c.credits, 0)
      .toFixed(2),
  );
  const umnIp = Number(
    activeList
      .filter((c) => c.status !== "completed" && c.credit_source === "institutional")
      .reduce((s, c) => s + c.credits, 0)
      .toFixed(2),
  );

  const sGradeCreditsUsed = Number(
    activeList
      .filter(
        (c) =>
          c.status === "completed" &&
          c.credit_source === "institutional" &&
          c.grade?.toUpperCase() === "S",
      )
      .reduce((s, c) => s + c.credits, 0)
      .toFixed(2),
  );

  // Track which courses have been assigned to a major slot (no double-counting major credit!)
  const majorCreditAssignedCodes = new Set<string>();

  const evalCourseGroups = (
    groups: typeof spec.admissionRequirements,
    category: EvaluatedRequirementNode["category"],
  ): {
    nodes: EvaluatedRequirementNode[];
    missing: Array<{ id: string; label: string; options: string[][] }>;
  } => {
    const nodes: EvaluatedRequirementNode[] = [];
    const missing: Array<{ id: string; label: string; options: string[][] }> = [];

    for (const grp of groups) {
      let chosenPathCourses: StudentCourseInput[] = [];
      for (const path of grp.paths) {
        if (path.every((code) => majorValidMap.has(code))) {
          chosenPathCourses = path.map((code) => majorValidMap.get(code)!);
          break;
        }
      }

      if (chosenPathCourses.length === 0) {
        // Check partial progress on any path
        for (const path of grp.paths) {
          const hits = path
            .filter((code) => majorValidMap.has(code))
            .map((code) => majorValidMap.get(code)!);
          if (hits.length > chosenPathCourses.length) {
            chosenPathCourses = hits;
          }
        }
        missing.push({ id: grp.id, label: grp.label, options: grp.paths });
      } else {
        for (const c of chosenPathCourses) {
          majorCreditAssignedCodes.add(c.course_code);
        }
      }

      const earnedCr = chosenPathCourses
        .filter((c) => c.status === "completed")
        .reduce((s, c) => s + c.credits, 0);
      const ipCr = chosenPathCourses
        .filter((c) => c.status !== "completed")
        .reduce((s, c) => s + c.credits, 0);

      const satisfiedFully = grp.paths.some((p) => p.every((code) => majorValidMap.has(code)));
      const status: EvalStatus = satisfiedFully
        ? deriveStatus(earnedCr, ipCr, grp.minCredits)
        : earnedCr + ipCr > 0
          ? "partial"
          : "incomplete";

      nodes.push({
        id: grp.id,
        title: grp.label,
        category,
        status,
        earnedCredits: earnedCr,
        inProgressCredits: ipCr,
        requiredCredits: grp.minCredits,
        remainingCredits: satisfiedFully ? 0 : Math.max(0, grp.minCredits - earnedCr - ipCr),
        earnedCount: chosenPathCourses.filter((c) => c.status === "completed").length,
        inProgressCount: chosenPathCourses.filter((c) => c.status !== "completed").length,
        requiredCount: grp.paths[0]?.length ?? 1,
        remainingCount: satisfiedFully ? 0 : 1,
        satisfiedBy: chosenPathCourses.map(toItem),
        eligibleOptions: Array.from(new Set(grp.paths.flat())),
        notes: grp.notes ? [grp.notes] : [],
        sourceUrl: spec.sourceUrl,
      });
    }

    return { nodes, missing };
  };

  // 2. First-Year Experience
  const fyeCourse = spec.firstYearExperience.courses
    .map((c) => majorValidMap.get(c))
    .find(Boolean);
  const missingFye = !fyeCourse && !options?.studentIsTransfer;

  // 3. Admission & Foundational Math/Science
  const admissionEval = evalCourseGroups(spec.admissionRequirements, "admission");
  const foundationalEval = evalCourseGroups(spec.foundationalMathScience, "foundational");

  // 4. Required EE Courses
  const reqEeChildren: EvaluatedRequirementNode[] = [];
  const missingRequiredCourses: string[] = [];

  for (const slot of spec.requiredEeCourses.requiredSlots) {
    const matched = slot.acceptedCodes.map((c) => majorValidMap.get(c)).find(Boolean);
    if (matched) {
      majorCreditAssignedCodes.add(matched.course_code);
    } else {
      missingRequiredCourses.push(slot.acceptedCodes[0]);
    }
    const earnedCr = matched?.status === "completed" ? matched.credits : 0;
    const ipCr = matched && matched.status !== "completed" ? matched.credits : 0;
    reqEeChildren.push({
      id: slot.id,
      title: slot.name,
      category: "required_ee",
      status: matched ? deriveStatus(earnedCr, ipCr, slot.credits) : "incomplete",
      earnedCredits: earnedCr,
      inProgressCredits: ipCr,
      requiredCredits: slot.credits,
      remainingCredits: matched ? 0 : slot.credits,
      earnedCount: matched?.status === "completed" ? 1 : 0,
      inProgressCount: matched && matched.status !== "completed" ? 1 : 0,
      requiredCount: 1,
      remainingCount: matched ? 0 : 1,
      satisfiedBy: matched ? [toItem(matched)] : [],
      eligibleOptions: slot.acceptedCodes,
      notes: [],
      sourceUrl: spec.requiredEeCourses.sourceUrl,
    });
  }

  // 5. Technical Elective Program
  const te = spec.technicalElectives;
  // Deduplicate cross-listed / dual-level equivalent pairs so neither side double-counts major credit
  const pairPartner = new Map<string, string>();
  for (const [a, b] of spec.technicalElectives.equivalentCoursePairs) {
    pairPartner.set(a, b);
    pairPartner.set(b, a);
  }
  const canonicalPairKey = (code: string) => {
    const partner = pairPartner.get(code);
    return partner ? [code, partner].sort().join("|") : code;
  };
  const seenEquivKeys = new Set<string>();
  const teEligibleCourses: StudentCourseInput[] = [];
  for (const c of activeList) {
    if (!isPassingMajor(c) || majorCreditAssignedCodes.has(c.course_code)) continue;
    const key = canonicalPairKey(c.course_code);
    if (seenEquivKeys.has(key)) continue;
    seenEquivKeys.add(key);
    teEligibleCourses.push(c);
  }

  // 5a. Senior Design
  const srDesignCourse = majorValidMap.get(te.seniorDesignCourse);
  if (srDesignCourse && !majorCreditAssignedCodes.has(srDesignCourse.course_code)) {
    majorCreditAssignedCodes.add(srDesignCourse.course_code);
  }
  const needsSeniorDesign = !srDesignCourse;
  if (needsSeniorDesign) {
    missingRequiredCourses.push(te.seniorDesignCourse);
  }

  // 5b. Honors Project & Co-op paired rules
  const [hon1, hon2] = te.labRequirement.honorsSequence;
  const honorsProjectActive =
    majorValidMap.has(hon1) && majorValidMap.has(hon2);
  const honorsCourses = honorsProjectActive
    ? [majorValidMap.get(hon1)!, majorValidMap.get(hon2)!]
    : [];

  const [coop1, coop2] = te.additionalElectives.coopPair;
  const coopActive = majorValidMap.has(coop1) && majorValidMap.has(coop2);
  const coopCourses = coopActive
    ? [majorValidMap.get(coop1)!, majorValidMap.get(coop2)!]
    : [];

  // 5c. Lab Requirement (Courses can overlap with Core EE & Breadth/Depth)
  const requiredLabCount = honorsProjectActive
    ? te.labRequirement.honorsReducedMinCourses
    : te.labRequirement.defaultMinCourses;
  const takenLabCourses = teEligibleCourses.filter((c) =>
    te.labRequirement.approvedLabCourses.includes(c.course_code),
  );
  const labEarnedCount = takenLabCourses.filter((c) => c.status === "completed").length;
  const labIpCount = takenLabCourses.filter((c) => c.status !== "completed").length;
  const remainingLabCoursesNeeded = Math.max(0, requiredLabCount - takenLabCourses.length);

  // 5d. Core 4xxx/5xxx EE coursework (min 22 cr; excludes EE 4981H & EE 4982V)
  const isCoreEeCourse = (code: string) =>
    (te.coreEePrefixes.some((p) => code.startsWith(p)) ||
      te.coreEeCrossListedAllowed.includes(code)) &&
    !te.coreEeExcluded.includes(code);

  const takenCoreEeCourses = teEligibleCourses.filter((c) => isCoreEeCourse(c.course_code));
  const coreEeEarnedCr = takenCoreEeCourses
    .filter((c) => c.status === "completed")
    .reduce((s, c) => s + c.credits, 0);
  const coreEeIpCr = takenCoreEeCourses
    .filter((c) => c.status !== "completed")
    .reduce((s, c) => s + c.credits, 0);
  const remainingCoreEeCreditsNeeded = Math.max(
    0,
    te.coreEeCreditsMin - coreEeEarnedCr - coreEeIpCr,
  );

  // 5e. Breadth and Depth (5 courses across 4 specialty areas: 3x1 + 1x2; no double-dipping dual-listed courses)
  const specialtyAreas = te.breadthAndDepth.specialtyAreas;
  const areaCourseMap: Record<string, string[]> = {};
  for (const area of specialtyAreas) {
    areaCourseMap[area.id] = [];
  }

  // Partition single-area vs dual-area taken core courses
  const takenSpecialtyCandidates = takenCoreEeCourses.filter((c) =>
    specialtyAreas.some((a) => a.courses.includes(c.course_code)),
  );
  const singleAreaCandidates: Array<{ code: string; areaId: string }> = [];
  const multiAreaCandidates: Array<{ code: string; areaIds: string[] }> = [];

  for (const c of takenSpecialtyCandidates) {
    const matchingAreas = specialtyAreas
      .filter((a) => a.courses.includes(c.course_code))
      .map((a) => a.id);
    if (matchingAreas.length === 1) {
      singleAreaCandidates.push({ code: c.course_code, areaId: matchingAreas[0] });
    } else if (matchingAreas.length > 1) {
      const override = options?.breadthOverrides?.[c.course_code];
      if (override && matchingAreas.includes(override)) {
        singleAreaCandidates.push({ code: c.course_code, areaId: override });
      } else {
        multiAreaCandidates.push({ code: c.course_code, areaIds: matchingAreas });
      }
    }
  }

  for (const item of singleAreaCandidates) {
    areaCourseMap[item.areaId].push(item.code);
  }
  // Deterministically assign dual-listed courses to maximize breadth first, then depth
  for (const item of multiAreaCandidates) {
    const emptyArea = item.areaIds.find((aid) => areaCourseMap[aid].length === 0);
    if (emptyArea) {
      areaCourseMap[emptyArea].push(item.code);
    } else {
      const singleCountArea = item.areaIds.find((aid) => areaCourseMap[aid].length === 1);
      const chosen = singleCountArea ?? item.areaIds[0];
      areaCourseMap[chosen].push(item.code);
    }
  }

  const areasCoveredCount = Object.values(areaCourseMap).filter((arr) => arr.length >= 1).length;
  const hasDepthArea = Object.values(areaCourseMap).some((arr) => arr.length >= 2);
  const remainingBreadthAreasNeeded = Math.max(
    0,
    te.breadthAndDepth.requiredAreasCount - areasCoveredCount,
  );
  const needsDepthCourse = !hasDepthArea;

  // 5f. Additional Approved Technical Electives (max 12 cr total, BUS/LAW/ENT max 4 cr)
  const addl = te.additionalElectives;
  const isAdditionalCourse = (code: string) => {
    if (isCoreEeCourse(code)) return false;
    if (addl.excludedCourses.includes(code)) return false;
    if (addl.honorsPair.includes(code)) return honorsProjectActive;
    if (addl.coopPair.includes(code)) return coopActive;
    if (addl.busLawEntCourses.includes(code)) return true;
    if (addl.approvedCourses.includes(code)) return true;
    return addl.approvedWildcardPrefixes.some((p) => code.startsWith(p));
  };

  // Apply completed additional electives before in-progress/planned courses, enforcing UMN APAS limits:
  // up to 12 credits total for Additional Tech Electives (partial credit allowed for the boundary course, matching APAS)
  // and up to 4 whole credits total for BUS/LAW/ENT.
  const statusPriority = (s: StudentCourseInput["status"]) =>
    s === "completed" ? 0 : s === "in_progress" ? 1 : 2;
  const candidateAddl = teEligibleCourses
    .filter((c) => isAdditionalCourse(c.course_code))
    .sort((a, b) => statusPriority(a.status) - statusPriority(b.status));

  interface AcceptedAddlEntry {
    course: StudentCourseInput;
    appliedCredits: number;
  }
  const acceptedAddlEntries: AcceptedAddlEntry[] = [];
  const unappliedMajorElectives: Record<string, string> = {};
  let busCreditsUsed = 0;
  let addlCreditsUsed = 0;

  for (const c of candidateAddl) {
    const isBus = addl.busLawEntCourses.includes(c.course_code);
    if (isBus && busCreditsUsed + c.credits > addl.busLawEntMaxCredits) {
      unappliedMajorElectives[c.course_code] = `Exceeds ${addl.busLawEntMaxCredits}-credit Business/Law/Entrepreneurship limit`;
      continue;
    }
    const remainingCap = Number((addl.maxCreditsAllowed - addlCreditsUsed).toFixed(2));
    if (remainingCap <= 0) {
      unappliedMajorElectives[c.course_code] = `Exceeds ${addl.maxCreditsAllowed}-credit Additional Tech Elective limit`;
      continue;
    }

    const appliedCredits = Number(Math.min(c.credits, remainingCap).toFixed(2));
    if (isBus) {
      busCreditsUsed = Number((busCreditsUsed + appliedCredits).toFixed(2));
    }
    addlCreditsUsed = Number((addlCreditsUsed + appliedCredits).toFixed(2));
    acceptedAddlEntries.push({ course: c, appliedCredits });
  }

  // Flag unpaired Honors/Co-op or S-graded potential tech electives for My Courses display
  for (const c of activeList) {
    if (majorValidMap.has(c.course_code)) {
      if (addl.honorsPair.includes(c.course_code) && !honorsProjectActive) {
        unappliedMajorElectives[c.course_code] = "Requires both EE 4981H and EE 4982V";
      } else if (addl.coopPair.includes(c.course_code) && !coopActive) {
        unappliedMajorElectives[c.course_code] = "Requires both CSE 4896 and CSE 4996";
      }
    } else if (
      c.status === "completed" &&
      c.grade?.trim().toUpperCase() === "S" &&
      isAdditionalCourse(c.course_code)
    ) {
      unappliedMajorElectives[c.course_code] =
        "Grade 'S' does not count toward EE major requirements";
    }
  }

  // Mark all counted tech elective courses as majorCreditAssignedCodes
  for (const c of [...takenCoreEeCourses, ...acceptedAddlEntries.map((e) => e.course)]) {
    majorCreditAssignedCodes.add(c.course_code);
  }

  const techEarnedCr =
    takenCoreEeCourses
      .filter((c) => c.status === "completed")
      .reduce((s, c) => s + c.credits, 0) +
    acceptedAddlEntries
      .filter((e) => e.course.status === "completed")
      .reduce((s, e) => s + e.appliedCredits, 0);
  const techIpCr =
    takenCoreEeCourses
      .filter((c) => c.status !== "completed")
      .reduce((s, c) => s + c.credits, 0) +
    acceptedAddlEntries
      .filter((e) => e.course.status !== "completed")
      .reduce((s, e) => s + e.appliedCredits, 0);

  const remainingTechElectiveCreditsNeeded = Math.max(
    0,
    te.totalCreditsMin - techEarnedCr - techIpCr,
  );
  const remainingAdditionalTechElectiveCap = Math.max(
    0,
    addl.maxCreditsAllowed - addlCreditsUsed,
  );

  // 6. Total Major Credits & Upper-Division Major Credits
  // Note: CSE 1001 does NOT count toward the 104 major credits in APAS (it sits in First-Year Experience & Non-applicable or separate)
  const majorAssignedList = Array.from(majorCreditAssignedCodes)
    .map((code) => majorValidMap.get(code)!)
    .filter(Boolean);

  const majorEarnedCr = Number(
    majorAssignedList
      .filter((c) => c.status === "completed")
      .reduce((s, c) => s + c.credits, 0)
      .toFixed(2),
  );
  const majorIpCr = Number(
    majorAssignedList
      .filter((c) => c.status !== "completed")
      .reduce((s, c) => s + c.credits, 0)
      .toFixed(2),
  );
  const remainingMajorCreditsNeeded = Math.max(
    0,
    spec.thresholds.majorCredits - majorEarnedCr - majorIpCr,
  );

  const upperDivMajorList = majorAssignedList.filter(
    (c) => c.credit_source === "institutional" && extractCourseLevel(c.course_code) >= 3000,
  );
  const upperDivMajorEarned = Number(
    upperDivMajorList
      .filter((c) => c.status === "completed")
      .reduce((s, c) => s + c.credits, 0)
      .toFixed(2),
  );
  const upperDivMajorIp = Number(
    upperDivMajorList
      .filter((c) => c.status !== "completed")
      .reduce((s, c) => s + c.credits, 0)
      .toFixed(2),
  );
  const remainingUpperDivMajorCreditsNeeded = Math.max(
    0,
    spec.thresholds.minUpperDivisionMajorCredits - upperDivMajorEarned - upperDivMajorIp,
  );

  // 7. Writing Intensive & Liberal Education
  const institutionalWiCourses = activeList.filter(
    (c) =>
      c.credit_source === "institutional" &&
      (c.course_code.endsWith("W") ||
        c.course_code.endsWith("V") ||
        getCatalogCourse(c.course_code)?.is_writing_intensive),
  );
  const upperDivWiCount = institutionalWiCourses
    .filter((c) => extractCourseLevel(c.course_code) >= 3000)
    .reduce((sum, c) => sum + (spec.writingIntensive.doubleCountCourses[c.course_code] ?? 1), 0);
  const lowerDivWiRaw = institutionalWiCourses.filter(
    (c) => extractCourseLevel(c.course_code) < 3000,
  ).length;
  const lowerDivWiCounted = Math.min(spec.writingIntensive.maxLowerDivisionWi, lowerDivWiRaw);
  const totalWiCounted = upperDivWiCount + lowerDivWiCounted;

  const hasFirstYearWriting = spec.writingIntensive.firstYearWritingCourses.some((code) =>
    activeByCode.has(code),
  );
  const hasUpperDivMajorWi = spec.writingIntensive.upperDivMajorWiOptions.some((code) =>
    activeByCode.has(code),
  );

  const remainingUpperDivWiCount = Math.max(
    0,
    spec.writingIntensive.minUpperDivisionWi - upperDivWiCount,
  );
  const remainingTotalWiCount = Math.max(
    0,
    spec.writingIntensive.totalWiCoursesRequired - totalWiCounted,
  );

  // Match LibEd areas via shared evaluator (7 Diversified Core + 4 of 5 Designated Themes incl. RPJ)
  const {
    libEdChildren,
    missingLibEdAreas,
    satisfiedAreaCount,
    inProgressAreaCount,
    requiredAreaCount,
    designatedThemesNote,
  } = evaluateLiberalEducationAreas(activeList, spec.liberalEducation, toItem);

  // Assemble hierarchical category tree for UI & summary
  const breadthChildren: EvaluatedRequirementNode[] = specialtyAreas.map((area) => {
    const codes = areaCourseMap[area.id] ?? [];
    const matched = codes.map((c) => majorValidMap.get(c)!).filter(Boolean);
    return {
      id: area.id,
      title: area.name,
      category: "breadth_depth",
      status:
        matched.length === 0
          ? "incomplete"
          : matched.some((m) => m.status === "completed")
            ? "complete"
            : "in_progress",
      earnedCredits: matched.filter((m) => m.status === "completed").reduce((s, m) => s + m.credits, 0),
      inProgressCredits: matched.filter((m) => m.status !== "completed").reduce((s, m) => s + m.credits, 0),
      requiredCredits: null,
      remainingCredits: 0,
      earnedCount: matched.filter((m) => m.status === "completed").length,
      inProgressCount: matched.filter((m) => m.status !== "completed").length,
      requiredCount: 1,
      remainingCount: matched.length === 0 ? 1 : 0,
      satisfiedBy: matched.map(toItem),
      eligibleOptions: area.courses,
      notes: [],
      sourceUrl: te.breadthAndDepth.sourceUrl,
    };
  });

  const techChildren: EvaluatedRequirementNode[] = [
    {
      id: "senior-design",
      title: "Senior Design Project (EE 4951W)",
      category: "tech_electives",
      status: srDesignCourse
        ? deriveStatus(
            srDesignCourse.status === "completed" ? srDesignCourse.credits : 0,
            srDesignCourse.status !== "completed" ? srDesignCourse.credits : 0,
            te.seniorDesignCredits,
          )
        : "incomplete",
      earnedCredits: srDesignCourse?.status === "completed" ? srDesignCourse.credits : 0,
      inProgressCredits: srDesignCourse && srDesignCourse.status !== "completed" ? srDesignCourse.credits : 0,
      requiredCredits: te.seniorDesignCredits,
      remainingCredits: srDesignCourse ? 0 : te.seniorDesignCredits,
      earnedCount: srDesignCourse?.status === "completed" ? 1 : 0,
      inProgressCount: srDesignCourse && srDesignCourse.status !== "completed" ? 1 : 0,
      requiredCount: 1,
      remainingCount: srDesignCourse ? 0 : 1,
      satisfiedBy: srDesignCourse ? [toItem(srDesignCourse)] : [],
      eligibleOptions: [te.seniorDesignCourse],
      notes: [],
      sourceUrl: te.sourceUrl,
    },
    {
      id: te.labRequirement.id,
      title: `EE Laboratory Requirement (${requiredLabCount} ${requiredLabCount === 1 ? "lab" : "labs"} required)`,
      category: "tech_electives",
      status: deriveStatus(labEarnedCount, labIpCount, requiredLabCount),
      earnedCredits: takenLabCourses.filter((c) => c.status === "completed").reduce((s, c) => s + c.credits, 0),
      inProgressCredits: takenLabCourses.filter((c) => c.status !== "completed").reduce((s, c) => s + c.credits, 0),
      requiredCredits: null,
      remainingCredits: 0,
      earnedCount: labEarnedCount,
      inProgressCount: labIpCount,
      requiredCount: requiredLabCount,
      remainingCount: remainingLabCoursesNeeded,
      satisfiedBy: takenLabCourses.map(toItem),
      eligibleOptions: te.labRequirement.approvedLabCourses,
      notes: honorsProjectActive
        ? ["Only 1 lab is required because both EE 4981H and EE 4982V (Honors Design Project) are present."]
        : ["Complete 2 approved EE laboratory courses (or 1 if completing Honors Design Project EE 4981H + EE 4982V)."],
      sourceUrl: te.labRequirement.sourceUrl,
    },
    {
      id: "core-ee-4xxx-5xxx",
      title: "Core 4xxx/5xxx EE Coursework (min 22 credits)",
      category: "tech_electives",
      status: deriveStatus(coreEeEarnedCr, coreEeIpCr, te.coreEeCreditsMin),
      earnedCredits: coreEeEarnedCr,
      inProgressCredits: coreEeIpCr,
      requiredCredits: te.coreEeCreditsMin,
      remainingCredits: remainingCoreEeCreditsNeeded,
      earnedCount: takenCoreEeCourses.filter((c) => c.status === "completed").length,
      inProgressCount: takenCoreEeCourses.filter((c) => c.status !== "completed").length,
      requiredCount: null,
      remainingCount: 0,
      satisfiedBy: takenCoreEeCourses.map(toItem),
      eligibleOptions: te.breadthAndDepth.specialtyAreas.flatMap((a) => a.courses),
      notes: [
        "Includes EE 4951W, EE labs, and EE breadth/depth courses. Excludes EE 4981H & EE 4982V. Cross-listed CSCI 4203 & CSCI 5204 count.",
      ],
      sourceUrl: te.sourceUrl,
    },
    {
      id: addl.id,
      title: "Additional Approved Technical Electives (up to 12 credits)",
      category: "tech_electives",
      status: addlCreditsUsed > 0 ? "complete" : "incomplete",
      earnedCredits: acceptedAddlEntries
        .filter((e) => e.course.status === "completed")
        .reduce((s, e) => s + e.appliedCredits, 0),
      inProgressCredits: acceptedAddlEntries
        .filter((e) => e.course.status !== "completed")
        .reduce((s, e) => s + e.appliedCredits, 0),
      requiredCredits: null,
      remainingCredits: 0,
      earnedCount: acceptedAddlEntries.filter((e) => e.course.status === "completed").length,
      inProgressCount: acceptedAddlEntries.filter((e) => e.course.status !== "completed").length,
      requiredCount: null,
      remainingCount: 0,
      satisfiedBy: acceptedAddlEntries.map((e) => ({
        ...toItem(e.course),
        credits: e.appliedCredits,
      })),
      eligibleOptions: [...addl.approvedCourses, ...addl.busLawEntCourses],
      notes: [
        `Max 12 credits apply toward the 34-credit Technical Elective total (${addlCreditsUsed}/12 used). Business/Law/Entrepreneurship courses capped at 4 credits (${busCreditsUsed}/4 used).`,
        ...acceptedAddlEntries
          .filter((e) => e.appliedCredits < e.course.credits)
          .map(
            (e) =>
              `${e.course.course_code} contributes ${e.appliedCredits} of ${e.course.credits} credits toward the ${addl.maxCreditsAllowed}-credit limit.`,
          ),
        ...(honorsCourses.length === 2 ? ["Includes Honors Project sequence (EE 4981H + EE 4982V)."] : []),
        ...(coopCourses.length === 2 ? ["Includes Co-op sequence (CSE 4896 + CSE 4996)."] : []),
      ],
      sourceUrl: addl.sourceUrl,
    },
  ];

  const wiAndLibEdCategory: EvaluatedRequirementNode = {
    id: "lib-ed-writing",
    title: "Liberal Education & Writing Intensive Requirements",
    category: "liberal_education",
    status:
      hasFirstYearWriting &&
      hasUpperDivMajorWi &&
      remainingUpperDivWiCount === 0 &&
      remainingTotalWiCount === 0 &&
      missingLibEdAreas.length === 0
        ? institutionalWiCourses.every((c) => c.status === "completed") &&
          libEdChildren.every((c) => c.status === "complete")
          ? "complete"
          : "in_progress"
        : "partial",
    earnedCredits: 0,
    inProgressCredits: 0,
    requiredCredits: null,
    remainingCredits: 0,
    earnedCount: satisfiedAreaCount,
    inProgressCount: inProgressAreaCount,
    requiredCount: requiredAreaCount + 2,
    remainingCount:
      missingLibEdAreas.length + (hasFirstYearWriting ? 0 : 1) + (hasUpperDivMajorWi ? 0 : 1),
    satisfiedBy: [],
    eligibleOptions: [],
    notes: [
      `Writing Intensive: ${totalWiCounted}/4 total (${upperDivWiCount}/2 upper-division). Transfer AP 'W' courses do not satisfy UMN WI.`,
      designatedThemesNote,
    ],
    sourceUrl: spec.liberalEducation.sourceUrl,
    children: [
      {
        id: "first-year-writing",
        title: "First-Year Writing (WRIT 1301 or WRIT 1401)",
        category: "liberal_education",
        status: hasFirstYearWriting ? "complete" : "incomplete",
        earnedCredits: 4,
        inProgressCredits: 0,
        requiredCredits: 4,
        remainingCredits: hasFirstYearWriting ? 0 : 4,
        earnedCount: hasFirstYearWriting ? 1 : 0,
        inProgressCount: 0,
        requiredCount: 1,
        remainingCount: hasFirstYearWriting ? 0 : 1,
        satisfiedBy: spec.writingIntensive.firstYearWritingCourses
          .map((c) => activeByCode.get(c))
          .filter((c): c is StudentCourseInput => Boolean(c))
          .map(toItem),
        eligibleOptions: spec.writingIntensive.firstYearWritingCourses,
        notes: [],
        sourceUrl: spec.writingIntensive.sourceUrl,
      },
      {
        id: "writing-intensive",
        title: "Writing Intensive (4 total, 2+ upper-division, 1+ in EE major)",
        category: "liberal_education",
        status:
          remainingTotalWiCount === 0 && remainingUpperDivWiCount === 0 && hasUpperDivMajorWi
            ? institutionalWiCourses.every((c) => c.status === "completed")
              ? "complete"
              : "in_progress"
            : institutionalWiCourses.length > 0
              ? "partial"
              : "incomplete",
        earnedCredits: 0,
        inProgressCredits: 0,
        requiredCredits: null,
        remainingCredits: 0,
        earnedCount: institutionalWiCourses.filter((c) => c.status === "completed").length,
        inProgressCount: institutionalWiCourses.filter((c) => c.status !== "completed").length,
        requiredCount: spec.writingIntensive.totalWiCoursesRequired,
        remainingCount: remainingTotalWiCount,
        satisfiedBy: institutionalWiCourses.map(toItem),
        eligibleOptions: spec.writingIntensive.upperDivMajorWiOptions,
        notes: [
          `Upper-division WI within major (${spec.writingIntensive.upperDivMajorWiOptions.join(" / ")}): ${hasUpperDivMajorWi ? "Covered" : "Needed"}.`,
        ],
        sourceUrl: spec.writingIntensive.sourceUrl,
      },
      ...libEdChildren,
    ],
  };

  const categories: EvaluatedRequirementNode[] = [
    {
      id: "university-credits",
      title: "University Credit, Campus & Major Minimums",
      category: "university",
      status: deriveStatus(earnedDegreeCredits, ipDegreeCredits, spec.thresholds.totalDegreeCredits),
      earnedCredits: earnedDegreeCredits,
      inProgressCredits: ipDegreeCredits,
      requiredCredits: spec.thresholds.totalDegreeCredits,
      remainingCredits: Math.max(
        0,
        spec.thresholds.totalDegreeCredits - earnedDegreeCredits - ipDegreeCredits,
      ),
      earnedCount: activeList.filter((c) => c.status === "completed").length,
      inProgressCount: activeList.filter((c) => c.status !== "completed").length,
      requiredCount: null,
      remainingCount: 0,
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [
        `Major credits: ${majorEarnedCr} earned + ${majorIpCr} in progress / ${spec.thresholds.majorCredits} required.`,
        `Upper-division major credits at UMN: ${upperDivMajorEarned} earned + ${upperDivMajorIp} in progress / ${spec.thresholds.minUpperDivisionMajorCredits} required.`,
      ],
      sourceUrl: spec.sourceUrl,
      children: [
        {
          id: "fye-node",
          title: spec.firstYearExperience.name,
          category: "university",
          status: fyeCourse
            ? deriveStatus(
                fyeCourse.status === "completed" ? fyeCourse.credits : 0,
                fyeCourse.status !== "completed" ? fyeCourse.credits : 0,
                1,
              )
            : options?.studentIsTransfer
              ? "complete"
              : "incomplete",
          earnedCredits: fyeCourse?.status === "completed" ? fyeCourse.credits : 0,
          inProgressCredits: fyeCourse && fyeCourse.status !== "completed" ? fyeCourse.credits : 0,
          requiredCredits: 1,
          remainingCredits: fyeCourse || options?.studentIsTransfer ? 0 : 1,
          earnedCount: fyeCourse ? 1 : 0,
          inProgressCount: 0,
          requiredCount: 1,
          remainingCount: fyeCourse || options?.studentIsTransfer ? 0 : 1,
          satisfiedBy: fyeCourse ? [toItem(fyeCourse)] : [],
          eligibleOptions: spec.firstYearExperience.courses,
          notes: options?.studentIsTransfer ? ["Exempt for transfer admission."] : [],
          sourceUrl: spec.firstYearExperience.sourceUrl,
        },
      ],
    },
    wiAndLibEdCategory,
    {
      id: "admission-requirements",
      title: "Admission Requirements (Lower-Division Engineering, Math & Science)",
      category: "admission",
      status:
        admissionEval.missing.length === 0
          ? admissionEval.nodes.every((n) => n.status === "complete")
            ? "complete"
            : "in_progress"
          : admissionEval.nodes.some((n) => n.earnedCount + n.inProgressCount > 0)
            ? "partial"
            : "incomplete",
      earnedCredits: admissionEval.nodes.reduce((s, n) => s + n.earnedCredits, 0),
      inProgressCredits: admissionEval.nodes.reduce((s, n) => s + n.inProgressCredits, 0),
      requiredCredits: 32,
      remainingCredits: admissionEval.nodes.reduce((s, n) => s + n.remainingCredits, 0),
      earnedCount: admissionEval.nodes.filter((n) => n.status === "complete").length,
      inProgressCount: admissionEval.nodes.filter((n) => n.status === "in_progress").length,
      requiredCount: admissionEval.nodes.length,
      remainingCount: admissionEval.missing.length,
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [],
      sourceUrl: spec.sourceUrl,
      children: admissionEval.nodes,
    },
    {
      id: "foundational-math-science",
      title: "Multivariable Calculus & Physics III / Chemistry II",
      category: "foundational",
      status:
        foundationalEval.missing.length === 0
          ? foundationalEval.nodes.every((n) => n.status === "complete")
            ? "complete"
            : "in_progress"
          : foundationalEval.nodes.some((n) => n.earnedCount + n.inProgressCount > 0)
            ? "partial"
            : "incomplete",
      earnedCredits: foundationalEval.nodes.reduce((s, n) => s + n.earnedCredits, 0),
      inProgressCredits: foundationalEval.nodes.reduce((s, n) => s + n.inProgressCredits, 0),
      requiredCredits: 8,
      remainingCredits: foundationalEval.nodes.reduce((s, n) => s + n.remainingCredits, 0),
      earnedCount: foundationalEval.nodes.filter((n) => n.status === "complete").length,
      inProgressCount: foundationalEval.nodes.filter((n) => n.status === "in_progress").length,
      requiredCount: foundationalEval.nodes.length,
      remainingCount: foundationalEval.missing.length,
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [],
      sourceUrl: spec.sourceUrl,
      children: foundationalEval.nodes,
    },
    {
      id: spec.requiredEeCourses.id,
      title: spec.requiredEeCourses.name,
      category: "required_ee",
      status: deriveStatus(
        reqEeChildren.reduce((s, n) => s + n.earnedCredits, 0),
        reqEeChildren.reduce((s, n) => s + n.inProgressCredits, 0),
        spec.requiredEeCourses.totalCredits,
      ),
      earnedCredits: reqEeChildren.reduce((s, n) => s + n.earnedCredits, 0),
      inProgressCredits: reqEeChildren.reduce((s, n) => s + n.inProgressCredits, 0),
      requiredCredits: spec.requiredEeCourses.totalCredits,
      remainingCredits: reqEeChildren.reduce((s, n) => s + n.remainingCredits, 0),
      earnedCount: reqEeChildren.filter((n) => n.status === "complete").length,
      inProgressCount: reqEeChildren.filter((n) => n.status === "in_progress").length,
      requiredCount: reqEeChildren.length,
      remainingCount: reqEeChildren.filter((n) => n.status === "incomplete").length,
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [],
      sourceUrl: spec.requiredEeCourses.sourceUrl,
      children: reqEeChildren,
    },
    {
      id: te.id,
      title: `${te.name} (34 credits minimum)`,
      category: "tech_electives",
      status:
        remainingTechElectiveCreditsNeeded === 0 &&
        remainingCoreEeCreditsNeeded === 0 &&
        remainingLabCoursesNeeded === 0 &&
        !needsSeniorDesign
          ? techChildren.every((c) => c.status === "complete")
            ? "complete"
            : "in_progress"
          : techEarnedCr + techIpCr > 0
            ? "partial"
            : "incomplete",
      earnedCredits: techEarnedCr,
      inProgressCredits: techIpCr,
      requiredCredits: te.totalCreditsMin,
      remainingCredits: remainingTechElectiveCreditsNeeded,
      earnedCount: takenCoreEeCourses.filter((c) => c.status === "completed").length +
        acceptedAddlEntries.filter((e) => e.course.status === "completed").length,
      inProgressCount: takenCoreEeCourses.filter((c) => c.status !== "completed").length +
        acceptedAddlEntries.filter((e) => e.course.status !== "completed").length,
      requiredCount: null,
      remainingCount: 0,
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [],
      sourceUrl: te.sourceUrl,
      children: techChildren,
    },
    {
      id: te.breadthAndDepth.id,
      title: `${te.breadthAndDepth.name} (4 areas: 3×1 + 1×2)`,
      category: "breadth_depth",
      status:
        remainingBreadthAreasNeeded === 0 && !needsDepthCourse
          ? breadthChildren
              .filter((c) => c.satisfiedBy.length > 0)
              .every((c) => c.status === "complete")
            ? "complete"
            : "in_progress"
          : areasCoveredCount > 0
            ? "partial"
            : "incomplete",
      earnedCredits: 0,
      inProgressCredits: 0,
      requiredCredits: null,
      remainingCredits: 0,
      earnedCount: Object.values(areaCourseMap).flat().filter(
        (code) => majorValidMap.get(code)?.status === "completed",
      ).length,
      inProgressCount: Object.values(areaCourseMap).flat().filter(
        (code) => majorValidMap.get(code)?.status !== "completed",
      ).length,
      requiredCount: te.breadthAndDepth.totalCoursesRequired,
      remainingCount:
        remainingBreadthAreasNeeded + (needsDepthCourse && areasCoveredCount >= 4 ? 1 : 0),
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [
        `Areas covered: ${areasCoveredCount}/4. Depth (2 courses in 1 specialty area): ${hasDepthArea ? "Satisfied" : "Needed"}.`,
      ],
      sourceUrl: te.breadthAndDepth.sourceUrl,
      children: breadthChildren,
    },
  ];

  const allComplete =
    earnedDegreeCredits >= spec.thresholds.totalDegreeCredits &&
    majorEarnedCr >= spec.thresholds.majorCredits &&
    remainingMajorCreditsNeeded === 0 &&
    missingRequiredCourses.length === 0 &&
    admissionEval.missing.length === 0 &&
    foundationalEval.missing.length === 0 &&
    remainingLabCoursesNeeded === 0 &&
    remainingCoreEeCreditsNeeded === 0 &&
    remainingTechElectiveCreditsNeeded === 0 &&
    remainingBreadthAreasNeeded === 0 &&
    !needsDepthCourse &&
    categories.every((c) => c.status === "complete");

  const allCoveredWithIp =
    earnedDegreeCredits + ipDegreeCredits >= spec.thresholds.totalDegreeCredits &&
    remainingMajorCreditsNeeded === 0 &&
    remainingUpperDivMajorCreditsNeeded === 0 &&
    missingRequiredCourses.length === 0 &&
    admissionEval.missing.length === 0 &&
    foundationalEval.missing.length === 0 &&
    remainingLabCoursesNeeded === 0 &&
    remainingCoreEeCreditsNeeded === 0 &&
    remainingTechElectiveCreditsNeeded === 0 &&
    remainingBreadthAreasNeeded === 0 &&
    !needsDepthCourse &&
    hasFirstYearWriting &&
    hasUpperDivMajorWi &&
    remainingUpperDivWiCount === 0 &&
    remainingTotalWiCount === 0 &&
    missingLibEdAreas.length === 0;

  const overallStatus: EvalStatus = allComplete
    ? "complete"
    : allCoveredWithIp
      ? "in_progress"
      : earnedDegreeCredits + ipDegreeCredits > 0
        ? "partial"
        : "incomplete";

  return {
    programCode: spec.programCode,
    programName: `${spec.majorName} ${spec.degreeType}`,
    catalogYear: spec.catalogYear,
    sourceUrl: spec.sourceUrl,
    overallStatus,
    totalDegreeCredits: {
      earned: earnedDegreeCredits,
      inProgress: ipDegreeCredits,
      required: spec.thresholds.totalDegreeCredits,
      remaining: Math.max(
        0,
        spec.thresholds.totalDegreeCredits - earnedDegreeCredits - ipDegreeCredits,
      ),
    },
    majorCredits: {
      earned: majorEarnedCr,
      inProgress: majorIpCr,
      required: spec.thresholds.majorCredits,
      remaining: remainingMajorCreditsNeeded,
    },
    upperDivisionMajorCredits: {
      earned: upperDivMajorEarned,
      inProgress: upperDivMajorIp,
      required: spec.thresholds.minUpperDivisionMajorCredits,
      remaining: remainingUpperDivMajorCreditsNeeded,
    },
    umnCampusCredits: {
      earned: umnEarned,
      inProgress: umnIp,
      required: spec.thresholds.minUmnCredits,
      remaining: Math.max(0, spec.thresholds.minUmnCredits - umnEarned - umnIp),
    },
    sGradeCreditsUsed,
    maxSGradeCredits: spec.thresholds.maxSGradeCredits,
    categories,
    outstandingSummary: {
      missingRequiredCourses: Array.from(new Set(missingRequiredCourses)),
      missingAdmissionGroups: admissionEval.missing,
      missingFoundationalGroups: foundationalEval.missing,
      missingFirstYearExperience: missingFye,
      missingFirstYearWriting: !hasFirstYearWriting,
      needsSeniorDesign,
      remainingLabCoursesNeeded,
      honorsProjectActive,
      remainingCoreEeCreditsNeeded,
      remainingTechElectiveCreditsNeeded,
      remainingAdditionalTechElectiveCap,
      remainingBreadthAreasNeeded,
      needsDepthCourse,
      breadthAreaCounts: areaCourseMap,
      remainingMajorCreditsNeeded,
      remainingTotalDegreeCreditsNeeded: Math.max(
        0,
        spec.thresholds.totalDegreeCredits - earnedDegreeCredits - ipDegreeCredits,
      ),
      remainingUpperDivMajorCreditsNeeded,
      missingUpperDivMajorWi: !hasUpperDivMajorWi,
      remainingUpperDivWiCount,
      remainingTotalWiCount,
      missingLibEdAreas,
    },
    ambiguousCourses,
    unappliedMajorElectives,
  };
}
