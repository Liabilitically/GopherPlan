import {
  arePrerequisitesMet,
  doesCourseMatchPrereqCode,
  expandCourseCodeVariants,
  getAllCatalogCourses,
  getApprovedRequirementTagsForCourse,
  getCatalogCourse,
  getCourseBaseCode,
  getSummerOfferingStatus,
  normalizeCourseCode,
  type GradeStats,
  type OfferingConfidence,
} from "@/lib/catalog";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";
import { DEFAULT_PROGRAM_CODE, parseProgramSelectionKey } from "@/data/cse-majors";
import { getApprovedRequirementTagsForProgram } from "@/data/cse-program-specs";
import {
  evaluateDegreeProgress,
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

function buildNonEnrolledCourseInputs(
  semesters: PlannedSemester[],
  skip?: { term: string; courseCode: string },
  replacement?: { term: string; replaceCode: string; withCode: string; credits: number; reqs: string[] },
): StudentCourseInput[] {
  const out: StudentCourseInput[] = [];
  for (const sem of semesters) {
    for (const c of sem.courses) {
      if (c.alreadyEnrolled) continue;
      if (skip && sem.term === skip.term && c.courseCode === skip.courseCode) {
        continue;
      }
      if (
        replacement &&
        sem.term === replacement.term &&
        c.courseCode === replacement.replaceCode
      ) {
        const cat = getCatalogCourse(replacement.withCode);
        out.push({
          course_code: replacement.withCode,
          title: cat?.title ?? replacement.withCode,
          credits: replacement.credits,
          grade: null,
          term: sem.term,
          status: "planned",
          credit_source: "institutional",
          applied_requirements: replacement.reqs,
        });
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

/**
 * Computes all catalog courses that can legitimately replace `targetCourseCode`
 * inside `targetTerm` while granting valid degree/major/LibEd credit.
 */
export function getEligibleReplacementOptions({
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
}): ReplacementCandidateOption[] {
  const targetNorm = normalizeCourseCode(targetCourseCode);
  const spec = getDegreeProgramSpec(plan.catalogYear);
  const { programCode, subplanId } = parseProgramSelectionKey(plan.programCode);
  const resolvedSubplan = plan.subplanId ?? subplanId;
  const isCustomMajor = programCode !== DEFAULT_PROGRAM_CODE;
  const targetSemIndex = plan.semesters.findIndex((s) => s.term === targetTerm);
  if (targetSemIndex < 0) return [];

  const targetSem = plan.semesters[targetSemIndex];
  const targetItem = targetSem.courses.find((c) => c.courseCode === targetNorm);
  const targetCredits = targetItem?.credits ?? getCatalogCourse(targetNorm)?.credits_min ?? 3;
  const remainingTermCreditsWithoutTarget = Math.max(0, targetSem.totalCredits - targetCredits);

  // Build equivalent pair partner lookup so cross-listed duplicates are rejected
  const equivPartner = new Map<string, string>();
  for (const [a, b] of spec.technicalElectives.equivalentCoursePairs) {
    equivPartner.set(a, b);
    equivPartner.set(b, a);
  }

  // Track already-used courses across existing coursework and all OTHER plan slots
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

  // Evaluate WITH target vs WITHOUT target to measure exact credit/requirement impact
  const withTargetCombined: StudentCourseInput[] = [
    ...existingCourses,
    ...buildNonEnrolledCourseInputs(plan.semesters),
  ];
  const withoutTargetCombined: StudentCourseInput[] = [
    ...existingCourses,
    ...buildNonEnrolledCourseInputs(plan.semesters, { term: targetTerm, courseCode: targetNorm }),
  ];

  const evalBefore = evaluateDegreeProgress(withTargetCombined, plan.catalogYear, {
    studentIsTransfer,
    programCode,
    subplanId: resolvedSubplan,
  });
  const evalWithout = evaluateDegreeProgress(withoutTargetCombined, plan.catalogYear, {
    studentIsTransfer,
    programCode,
    subplanId: resolvedSubplan,
  });

  const beforeOut = evalBefore.outstandingSummary;
  const withoutOut = evalWithout.outstandingSummary;

  const missingLibEdIdsBefore = new Set(beforeOut.missingLibEdAreas.map((a) => a.id));
  const missingLibEdIdsWithout = new Set(withoutOut.missingLibEdAreas.map((a) => a.id));
  const missingReqBefore = new Set(beforeOut.missingRequiredCourses);
  const missingAdmIdsBefore = new Set(beforeOut.missingAdmissionGroups.map((g) => g.id));
  const missingFndIdsBefore = new Set(beforeOut.missingFoundationalGroups.map((g) => g.id));

  // Identify every prerequisite clause on downstream courses that currently relies on `targetNorm`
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
  const results: ReplacementCandidateOption[] = [];

  for (const cand of getAllCatalogCourses()) {
    if (cand.code === targetNorm) continue;
    if (occupiedCodes.has(cand.code)) continue;
    if (NON_STANDARD_EXCLUDE.has(cand.code)) continue;
    if (cand.description.includes("(Inactive)")) continue;
    const credits = cand.credits_min > 0 ? cand.credits_min : 0;
    if (credits <= 0) continue;

    const tags = isCustomMajor
      ? getApprovedRequirementTagsForProgram(cand.code, programCode, plan.catalogYear, resolvedSubplan)
      : getApprovedRequirementTagsForCourse(cand.code, spec);
    if (tags.length === 0) continue;

    const tagLabels = tags.map((t) => t.label);
    const evalWithCand = evaluateDegreeProgress(
      [
        ...existingCourses,
        ...buildNonEnrolledCourseInputs(plan.semesters, undefined, {
          term: targetTerm,
          replaceCode: targetNorm,
          withCode: cand.code,
          credits,
          reqs: tagLabels,
        }),
      ],
      plan.catalogYear,
      { studentIsTransfer, programCode, subplanId: resolvedSubplan },
    );

    const candOut = evalWithCand.outstandingSummary;

    // Does replacing target with cand genuinely grant usable degree/requirement credit?
    const improvesTotal =
      evalWithCand.totalDegreeCredits.earned + evalWithCand.totalDegreeCredits.inProgress >
        evalWithout.totalDegreeCredits.earned + evalWithout.totalDegreeCredits.inProgress &&
      withoutOut.remainingTotalDegreeCreditsNeeded > 0;
    const improvesMajor =
      evalWithCand.majorCredits.earned + evalWithCand.majorCredits.inProgress >
      evalWithout.majorCredits.earned + evalWithout.majorCredits.inProgress;
    const improvesCoreEe = candOut.remainingCoreEeCreditsNeeded < withoutOut.remainingCoreEeCreditsNeeded;
    const improvesTech =
      candOut.remainingTechElectiveCreditsNeeded < withoutOut.remainingTechElectiveCreditsNeeded;
    const improvesLab = candOut.remainingLabCoursesNeeded < withoutOut.remainingLabCoursesNeeded;
    const improvesBreadth =
      candOut.remainingBreadthAreasNeeded < withoutOut.remainingBreadthAreasNeeded ||
      (withoutOut.needsDepthCourse && !candOut.needsDepthCourse);
    const improvesReq =
      candOut.missingRequiredCourses.length < withoutOut.missingRequiredCourses.length ||
      candOut.missingAdmissionGroups.length < withoutOut.missingAdmissionGroups.length ||
      candOut.missingFoundationalGroups.length < withoutOut.missingFoundationalGroups.length ||
      (withoutOut.missingFirstYearExperience && !candOut.missingFirstYearExperience) ||
      (withoutOut.missingFirstYearWriting && !candOut.missingFirstYearWriting);
    const improvesWi =
      candOut.remainingTotalWiCount < withoutOut.remainingTotalWiCount ||
      candOut.remainingUpperDivWiCount < withoutOut.remainingUpperDivWiCount ||
      (withoutOut.missingUpperDivMajorWi && !candOut.missingUpperDivMajorWi);
    const improvesLibEd =
      candOut.missingLibEdAreas.length < withoutOut.missingLibEdAreas.length;

    const earnsDegreeCredit =
      improvesMajor ||
      improvesCoreEe ||
      improvesTech ||
      improvesLab ||
      improvesBreadth ||
      improvesReq ||
      improvesWi ||
      improvesLibEd ||
      improvesTotal;

    if (!earnsDegreeCredit) continue;

    // Check whether swapping to `cand` keeps every requirement covered that `target` covered
    const advisoryNotes: string[] = [];
    if (candOut.missingRequiredCourses.some((r) => !missingReqBefore.has(r))) {
      advisoryNotes.push(
        `Leaves required course missing: ${candOut.missingRequiredCourses.filter((r) => !missingReqBefore.has(r)).join(", ")}`,
      );
    }
    if (candOut.missingAdmissionGroups.some((g) => !missingAdmIdsBefore.has(g.id))) {
      advisoryNotes.push(
        `Leaves admission group open: ${candOut.missingAdmissionGroups.filter((g) => !missingAdmIdsBefore.has(g.id)).map((g) => g.label).join(", ")}`,
      );
    }
    if (candOut.missingFoundationalGroups.some((g) => !missingFndIdsBefore.has(g.id))) {
      advisoryNotes.push(
        `Leaves foundational requirement open: ${candOut.missingFoundationalGroups.filter((g) => !missingFndIdsBefore.has(g.id)).map((g) => g.label).join(", ")}`,
      );
    }
    if (candOut.remainingLabCoursesNeeded > beforeOut.remainingLabCoursesNeeded) {
      advisoryNotes.push("Does not satisfy an open EE Laboratory requirement slot");
    }
    if (candOut.remainingCoreEeCreditsNeeded > beforeOut.remainingCoreEeCreditsNeeded) {
      advisoryNotes.push(
        `Leaves ${candOut.remainingCoreEeCreditsNeeded - beforeOut.remainingCoreEeCreditsNeeded} cr of Core 4xxx/5xxx EE open`,
      );
    }
    if (candOut.remainingTechElectiveCreditsNeeded > beforeOut.remainingTechElectiveCreditsNeeded) {
      advisoryNotes.push(
        `Leaves ${candOut.remainingTechElectiveCreditsNeeded - beforeOut.remainingTechElectiveCreditsNeeded} cr of Technical Electives open`,
      );
    }
    if (
      candOut.remainingBreadthAreasNeeded > beforeOut.remainingBreadthAreasNeeded ||
      (!beforeOut.needsDepthCourse && candOut.needsDepthCourse)
    ) {
      advisoryNotes.push("Does not preserve full EE Breadth & Depth coverage");
    }
    if (!beforeOut.missingUpperDivMajorWi && candOut.missingUpperDivMajorWi) {
      advisoryNotes.push("Does not satisfy Upper-Division Writing Intensive in Major");
    }
    const lostLibEd = candOut.missingLibEdAreas.filter((a) => !missingLibEdIdsBefore.has(a.id));
    if (lostLibEd.length > 0) {
      advisoryNotes.push(`Leaves LibEd open: ${lostLibEd.map((a) => a.name).join(", ")}`);
    }
    if (candOut.remainingMajorCreditsNeeded > beforeOut.remainingMajorCreditsNeeded) {
      advisoryNotes.push(
        `Reduces major credits applied by ${candOut.remainingMajorCreditsNeeded - beforeOut.remainingMajorCreditsNeeded} cr`,
      );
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

    // Also reward candidates that cover NEW LibEd areas opened by target removal
    const closedLibEdCount = Array.from(missingLibEdIdsWithout).filter(
      (id) => !candOut.missingLibEdAreas.some((a) => a.id === id),
    ).length;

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
    const sortScore =
      (matchLevel === "exact_fit" ? 1000 : 0) +
      (offeredInTargetSeason ? 250 : 0) +
      (prereqCheck.met ? 200 : 0) +
      (fitsCreditLimit ? 150 : 0) +
      closedLibEdCount * 40 +
      careerHit * 20 +
      gpaScore;

    results.push({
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
      advisoryNotes,
      careerTags: cand.career_tags,
      sortScore,
    });
  }

  results.sort(
    (a, b) => b.sortScore - a.sortScore || a.courseCode.localeCompare(b.courseCode),
  );

  return results;
}

/**
 * Computes all catalog courses that a user can manually add to `targetTerm`
 * (including Fall, Spring, or Summer), showing requirement fit, prereq readiness,
 * credit cap impact, GopherGrades, and Summer offering verification.
 */
export function getAddableCourseOptions({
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
}): ReplacementCandidateOption[] {
  const spec = getDegreeProgramSpec(plan.catalogYear);
  const { programCode, subplanId } = parseProgramSelectionKey(plan.programCode);
  const resolvedSubplan = plan.subplanId ?? subplanId;
  const isCustomMajor = programCode !== DEFAULT_PROGRAM_CODE;
  const targetSemIndex = plan.semesters.findIndex((s) => s.term === targetTerm);
  const targetOrd =
    parseTermOrdinal(targetTerm)?.order ?? 0;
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
  const baseEval = evaluateDegreeProgress(baseCombined, plan.catalogYear, {
    studentIsTransfer,
    programCode,
    subplanId: resolvedSubplan,
  });
  const baseOut = baseEval.outstandingSummary;

  const results: ReplacementCandidateOption[] = [];

  for (const cand of getAllCatalogCourses()) {
    if (existingUsed.has(cand.code)) continue;
    if (currentTermSet.has(cand.code)) continue;
    if (NON_STANDARD_EXCLUDE.has(cand.code)) continue;
    if (cand.description.includes("(Inactive)")) continue;
    const credits = cand.credits_min > 0 ? cand.credits_min : 0;
    if (credits <= 0) continue;

    const tags = isCustomMajor
      ? getApprovedRequirementTagsForProgram(cand.code, programCode, plan.catalogYear, resolvedSubplan)
      : getApprovedRequirementTagsForCourse(cand.code, spec);
    const tagLabels = tags.length > 0 ? tags.map((t) => t.label) : ["General Elective Credit"];

    let helpsOpenRequirement = baseOut.remainingTotalDegreeCreditsNeeded > 0;
    if (tags.length > 0) {
      const evalWithCand = evaluateDegreeProgress(
        [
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
        ],
        plan.catalogYear,
        { studentIsTransfer, programCode, subplanId: resolvedSubplan },
      );
      const candOut = evalWithCand.outstandingSummary;

      helpsOpenRequirement =
        candOut.remainingLabCoursesNeeded < baseOut.remainingLabCoursesNeeded ||
        candOut.remainingCoreEeCreditsNeeded < baseOut.remainingCoreEeCreditsNeeded ||
        candOut.remainingTechElectiveCreditsNeeded < baseOut.remainingTechElectiveCreditsNeeded ||
        candOut.remainingBreadthAreasNeeded < baseOut.remainingBreadthAreasNeeded ||
        (baseOut.needsDepthCourse && !candOut.needsDepthCourse) ||
        candOut.missingRequiredCourses.length < baseOut.missingRequiredCourses.length ||
        candOut.missingAdmissionGroups.length < baseOut.missingAdmissionGroups.length ||
        candOut.missingFoundationalGroups.length < baseOut.missingFoundationalGroups.length ||
        candOut.remainingMajorCreditsNeeded < baseOut.remainingMajorCreditsNeeded ||
        candOut.missingLibEdAreas.length < baseOut.missingLibEdAreas.length ||
        candOut.remainingTotalDegreeCreditsNeeded < baseOut.remainingTotalDegreeCreditsNeeded;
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
      advisoryNotes.push(`Currently scheduled in ${currentlyInPlanTerm} — adding here moves it to ${targetTerm}`);
    }
    if (targetSeason === "Summer" && summerOfferingStatus === "unverified_summer") {
      advisoryNotes.push("Summer offering unverified — check Schedule Builder / MyU");
    }

    const careerHit = cand.career_tags.filter((t) => careerInterests.includes(t)).length;
    const gpaScore = cand.grade_stats?.avg_gpa ? cand.grade_stats.avg_gpa * 5 : 0;
    const sortScore =
      (helpsOpenRequirement ? 900 : 0) +
      (offeredInTargetSeason ? 250 : 0) +
      (prereqCheck.met ? 200 : 0) +
      (fitsCreditLimit ? 150 : 0) +
      (currentlyInPlanTerm ? -80 : 0) +
      careerHit * 20 +
      gpaScore;

    results.push({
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
    });
  }

  results.sort(
    (a, b) => b.sortScore - a.sortScore || a.courseCode.localeCompare(b.courseCode),
  );

  return results;
}
