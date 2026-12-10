import { describe, expect, it } from "vitest";
import { parseApasPages } from "@/lib/apas/parser";
import {
  addCourseToPlan,
  excludeCourseFromPlan,
  generateGraduationPlan,
  getLockedPlannedCourseInputs,
  getNextPlanningTerm,
  getUpcomingGraduationTerms,
  parseTermOrdinal,
  replaceCourseInPlan,
  setPlanCoursesLockState,
} from "@/lib/planner/solver";
import { evaluateDegreeProgress } from "@/lib/degree-engine/evaluator";
import {
  getAddableCourseOptions,
  getAddableCourseOptionsAsync,
  getEligibleReplacementOptions,
  getEligibleReplacementOptionsAsync,
} from "@/lib/planner/replacements";
import { arePrerequisitesMet, getSummerOfferingStatus } from "@/lib/catalog";
import type { StudentCourseInput } from "@/lib/degree-engine/evaluator";
import { SANITIZED_UMN_EE_APAS_PAGES } from "./fixtures/sanitized-umn-ee-apas";

describe("Deterministic Graduation Plan Solver", () => {
  const realAudit = parseApasPages(SANITIZED_UMN_EE_APAS_PAGES);
  const realCourses: StudentCourseInput[] = [
    ...realAudit.completed_courses,
    ...realAudit.in_progress_courses,
  ];

  it("generates a feasible plan from the real 11-page APAS report satisfying ALL remaining requirements", () => {
    const plan = generateGraduationPlan(realCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 15,
      strategy: "balanced",
      careerInterests: ["embedded-systems"],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-07T18:00:00Z"),
    });

    expect(plan.isFeasible).toBe(true);
    expect(plan.feasibilityNotes).toHaveLength(0);
    expect(plan.semesters[0]?.term).toBe("Spring 2027");
    expect(plan.postPlanEvaluation.outstandingSummary.missingRequiredCourses).toHaveLength(0);
    expect(plan.postPlanEvaluation.outstandingSummary.remainingCoreEeCreditsNeeded).toBe(0);
    expect(plan.postPlanEvaluation.outstandingSummary.remainingTechElectiveCreditsNeeded).toBe(0);
    expect(plan.postPlanEvaluation.outstandingSummary.remainingBreadthAreasNeeded).toBe(0);
    expect(plan.postPlanEvaluation.outstandingSummary.needsDepthCourse).toBe(false);
    expect(plan.postPlanEvaluation.outstandingSummary.remainingMajorCreditsNeeded).toBe(0);

    const plannedCodes = plan.semesters.flatMap((s) => s.courses.map((c) => c.courseCode));
    expect(plannedCodes).toContain("EE 3601");
    expect(plannedCodes).toContain("EE 4951W");

    // Verify every semester obeys credit cap (for newly scheduled courses) and prerequisite ordering
    const completedSoFar = new Set(
      realCourses
        .filter((c) => c.term !== "Spring 2027")
        .map((c) => c.course_code),
    );
    for (const sem of plan.semesters) {
      const hasSolverScheduled = sem.courses.some((c) => !c.alreadyEnrolled);
      if (hasSolverScheduled) {
        expect(sem.totalCredits).toBeLessThanOrEqual(15);
      }
      const currentSet = new Set(sem.courses.map((c) => c.courseCode));
      for (const c of sem.courses) {
        const prereq = arePrerequisitesMet(c.courseCode, completedSoFar, currentSet);
        expect(prereq.met).toBe(true);
      }
      for (const c of sem.courses) completedSoFar.add(c.courseCode);
    }
  });

  it("produces distinct recommendations for career-focused vs GPA-focused strategies", () => {
    const controlsPlan = generateGraduationPlan(realCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 15,
      strategy: "career",
      careerInterests: ["controls-robotics"],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
    });

    const vlsiPlan = generateGraduationPlan(realCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 15,
      strategy: "career",
      careerInterests: ["vlsi-chip-design"],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
    });

    const gpaPlan = generateGraduationPlan(realCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 15,
      strategy: "gpa",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
    });

    expect(controlsPlan.isFeasible).toBe(true);
    expect(vlsiPlan.isFeasible).toBe(true);
    expect(gpaPlan.isFeasible).toBe(true);

    const controlsCodes = controlsPlan.semesters.flatMap((s) => s.courses.map((c) => c.courseCode));
    const vlsiCodes = vlsiPlan.semesters.flatMap((s) => s.courses.map((c) => c.courseCode));
    expect(controlsCodes).not.toEqual(vlsiCodes);
  });

  it("respects Fall-only / Spring-only offering terms and prerequisite ordering (e.g. EE 4231 Fall only)", () => {
    const plan = generateGraduationPlan(realCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2028",
      maxCreditsPerSemester: 16,
      strategy: "career",
      careerInterests: ["controls-robotics"],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
    });

    expect(plan.isFeasible).toBe(true);
    for (const sem of plan.semesters) {
      for (const c of sem.courses) {
        if (c.courseCode === "EE 4231") {
          expect(sem.season).toBe("Fall");
        }
        if (c.courseCode === "EE 4341") {
          expect(sem.season).toBe("Spring");
        }
      }
    }
  });

  it("flags an impossible graduation date cleanly instead of fabricating an invalid plan", () => {
    const impossible = generateGraduationPlan(realCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Fall 2027",
      maxCreditsPerSemester: 12,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
    });

    expect(impossible.isFeasible).toBe(false);
    expect(impossible.feasibilityNotes.length).toBeGreaterThan(0);
  });

  it("respects locked course placements and excluded courses", () => {
    const lockedPlan = generateGraduationPlan(realCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 15,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: ["EE 4501"],
      lockedAssignments: {
        "EE 3601": "Spring 2028",
      },
    });

    expect(lockedPlan.isFeasible).toBe(true);
    const sp28 = lockedPlan.semesters.find((s) => s.term === "Spring 2028");
    expect(sp28?.courses.some((c) => c.courseCode === "EE 3601" && c.locked)).toBe(true);
    const allCodes = lockedPlan.semesters.flatMap((s) => s.courses.map((c) => c.courseCode));
    expect(allCodes).not.toContain("EE 4501");
  });

  it("flags infeasibility if student excludes a mandatory required course with no substitute", () => {
    const badExclude = generateGraduationPlan(realCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 16,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: ["EE 3601"],
      lockedAssignments: {},
    });

    expect(badExclude.isFeasible).toBe(false);
    expect(badExclude.feasibilityNotes.some((n) => n.includes("EE 3601"))).toBe(true);
  });

  it("plans from lower-division completion through labs, required EE, breadth/depth, and senior design", () => {
    const lowerDivCourses: StudentCourseInput[] = [
      { course_code: "CSE 1001", credits: 1, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1371", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1372", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2373", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2374", credits: 4, grade: "A", term: "Spring 2027", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1061", credits: 3, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1065", credits: 1, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1301W", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1302W", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 2503", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 1301", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "EE 2015", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 2301", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "WRIT 1301", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "HIST 1301", credits: 3, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional", applied_requirements: ["Historical Perspectives"] },
      { course_code: "ECON 1101", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional", applied_requirements: ["Social Sciences"] },
      { course_code: "ARTS 1001", credits: 3, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional", applied_requirements: ["Arts/Humanities", "Race, Power, and Justice in the United States"] },
      { course_code: "ENGL 1001W", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional", applied_requirements: ["Literature"] },
      { course_code: "GEOG 1403", credits: 4, grade: "A", term: "Spring 2027", status: "completed", credit_source: "institutional", applied_requirements: ["Biological Sciences with Lab", "The Environment"] },
      { course_code: "HIST 1031", credits: 3, grade: "A", term: "Spring 2027", status: "completed", credit_source: "institutional", applied_requirements: ["Global Perspectives"] },
      { course_code: "BBE 1002", credits: 3, grade: "A", term: "Spring 2027", status: "completed", credit_source: "institutional", applied_requirements: ["Technology and Society"] },
    ];

    const plan = generateGraduationPlan(lowerDivCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2030",
      maxCreditsPerSemester: 16,
      strategy: "balanced",
      careerInterests: ["power-energy"],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      startAfterTerm: "Spring 2027",
    });

    expect(plan.isFeasible).toBe(true);
    expect(plan.postPlanEvaluation.outstandingSummary.remainingLabCoursesNeeded).toBe(0);
    expect(plan.postPlanEvaluation.outstandingSummary.missingRequiredCourses).toHaveLength(0);
    expect(plan.postPlanEvaluation.outstandingSummary.remainingBreadthAreasNeeded).toBe(0);
    expect(plan.postPlanEvaluation.outstandingSummary.needsDepthCourse).toBe(false);

    // Ensure EE 2115 comes strictly before EE 3015, and EE 3015 comes strictly before EE 4951W
    const termOf = new Map<string, number>();
    for (const sem of plan.semesters) {
      const ord = parseTermOrdinal(sem.term)!.order;
      for (const c of sem.courses) termOf.set(c.courseCode, ord);
    }
    expect(termOf.get("EE 2115")!).toBeLessThan(termOf.get("EE 3015")!);
    expect(termOf.get("EE 3015")!).toBeLessThan(termOf.get("EE 4951W")!);
  });

  it("leverages multi-requirement LibEd courses (ARTS 1001, GEOG 1403, ECON 1101) to satisfy paired themes together", () => {
    const stemOnlyCourses: StudentCourseInput[] = [
      { course_code: "CSE 1001", credits: 1, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1371", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1372", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2373", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2374", credits: 4, grade: "A", term: "Spring 2027", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1071", credits: 3, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1065", credits: 1, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1301W", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1302W", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 2503", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 1301", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "EE 2015", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 2301", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "WRIT 1301", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
    ];

    const plan = generateGraduationPlan(stemOnlyCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2030",
      maxCreditsPerSemester: 17,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      startAfterTerm: "Spring 2027",
    });

    expect(plan.postPlanEvaluation.outstandingSummary.missingLibEdAreas).toHaveLength(0);
    const plannedItems = plan.semesters.flatMap((s) => s.courses);
    const arts1001 = plannedItems.find((c) => c.courseCode === "ARTS 1001");
    expect(arts1001).toBeDefined();
    expect(arts1001?.satisfiesRequirements.some((r) => r.includes("Arts/Humanities"))).toBe(true);
    expect(arts1001?.satisfiesRequirements.some((r) => r.includes("Race, Power"))).toBe(true);
  });

  it("includes Spring 2027 in available terms and first planned semester when running in December 2026", () => {
    const dec2026 = new Date("2026-12-07T18:00:00Z");
    expect(getNextPlanningTerm(dec2026)).toBe("Spring 2027");
    const terms = getUpcomingGraduationTerms(dec2026);
    expect(terms[0]).toBe("Spring 2027");
    expect(terms[1]).toBe("Fall 2027");

    // Case 1: Empty course list in December 2026 starts planning in Spring 2027
    const emptyPlan = generateGraduationPlan([], {
      catalogYear: "Fall 2026",
      targetGradTerm: "Spring 2030",
      maxCreditsPerSemester: 16,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: dec2026,
    });
    expect(emptyPlan.semesters[0]?.term).toBe("Spring 2027");

    // Case 2: Student finishing Fall 2026 (or earlier like Spring 2026) still gets Spring 2027 scheduled
    const fall2026Courses: StudentCourseInput[] = [
      { course_code: "CSE 1001", credits: 1, grade: "A", term: "Fall 2026", status: "in_progress", credit_source: "institutional" },
      { course_code: "MATH 1371", credits: 4, grade: "A", term: "Fall 2026", status: "in_progress", credit_source: "institutional" },
    ];
    const fall26Plan = generateGraduationPlan(fall2026Courses, {
      catalogYear: "Fall 2026",
      targetGradTerm: "Spring 2027",
      maxCreditsPerSemester: 16,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: dec2026,
    });
    expect(fall26Plan.semesters.map((s) => s.term)).toEqual(["Spring 2027"]);
    expect(fall26Plan.semesters[0]?.courses.some((c) => c.courseCode === "MATH 1372")).toBe(true);

    // Case 3: Student with partial Spring 2027 enrollment (< maxCredits) gets additional courses scheduled into Spring 2027
    const partialSpring27Courses: StudentCourseInput[] = [
      { course_code: "MATH 1371", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 1301", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1372", credits: 4, grade: null, term: "Spring 2027", status: "in_progress", credit_source: "institutional" },
    ];
    const partialSp27Plan = generateGraduationPlan(partialSpring27Courses, {
      catalogYear: "Fall 2026",
      targetGradTerm: "Spring 2027",
      maxCreditsPerSemester: 16,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: dec2026,
    });
    expect(partialSp27Plan.semesters[0]?.term).toBe("Spring 2027");
    expect(partialSp27Plan.semesters[0]?.courses.some((c) => c.courseCode === "MATH 1372" && c.alreadyEnrolled)).toBe(true);
    expect(partialSp27Plan.semesters[0]?.courses.some((c) => !c.alreadyEnrolled)).toBe(true);
    expect(partialSp27Plan.semesters[0]?.totalCredits).toBeGreaterThan(4);
    expect(partialSp27Plan.semesters[0]?.totalCredits).toBeLessThanOrEqual(16);
  });

  it("empties excluded course spots without repopulating and finds eligible credit-bearing replacements", () => {
    const prefs = {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 16,
      strategy: "balanced" as const,
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-07T18:00:00Z"),
    };
    const basePlan = generateGraduationPlan(realCourses, prefs);

    // Find a non-enrolled planned elective (e.g. not EE 3601 mandatory solo course)
    const targetSem = basePlan.semesters.find((s) =>
      s.courses.some((c) => !c.alreadyEnrolled && c.courseCode !== "EE 3601" && c.courseCode !== "EE 4951W"),
    )!;
    const targetCourse = targetSem.courses.find(
      (c) => !c.alreadyEnrolled && c.courseCode !== "EE 3601" && c.courseCode !== "EE 4951W",
    )!;

    // 1. Exclude must leave that semester slot empty (fewer courses, same other courses, NO auto-fill)
    const excludedRes = excludeCourseFromPlan(
      realCourses,
      basePlan.semesters,
      targetCourse.courseCode,
      prefs,
    );
    const updatedTargetSem = excludedRes.plan.semesters.find((s) => s.term === targetSem.term)!;
    expect(updatedTargetSem.courses.length).toBe(targetSem.courses.length - 1);
    expect(updatedTargetSem.courses.some((c) => c.courseCode === targetCourse.courseCode)).toBe(false);
    expect(updatedTargetSem.totalCredits).toBe(
      Number((targetSem.totalCredits - targetCourse.credits).toFixed(2)),
    );
    expect(excludedRes.excludedCourses).toContain(targetCourse.courseCode);

    // 2. Eligible replacement options must include credit-earning alternatives with descriptions & GopherGrades
    const options = getEligibleReplacementOptions({
      targetCourseCode: targetCourse.courseCode,
      targetTerm: targetSem.term,
      plan: basePlan,
      existingCourses: realCourses,
    });
    expect(options.length).toBeGreaterThan(5);
    expect(options.every((o) => o.earnsDegreeCredit)).toBe(true);
    expect(options.every((o) => o.description.length > 0)).toBe(true);
    expect(options.some((o) => o.gradeStats !== null)).toBe(true);
    // Must never suggest the target itself or already-enrolled/planned courses
    const occupied = new Set([
      ...realCourses.map((c) => c.course_code),
      ...basePlan.semesters.flatMap((s) => s.courses.map((c) => c.courseCode)),
    ]);
    expect(options.every((o) => !occupied.has(o.courseCode))).toBe(true);

    // 3. Selecting a replacement replaces exact slot and locks it in place
    const chosen = options.find((o) => o.matchLevel === "exact_fit") ?? options[0];
    const replacedRes = replaceCourseInPlan(
      realCourses,
      basePlan.semesters,
      targetCourse.courseCode,
      chosen.courseCode,
      targetSem.term,
      prefs,
    );
    const replacedSem = replacedRes.plan.semesters.find((s) => s.term === targetSem.term)!;
    expect(replacedSem.courses.length).toBe(targetSem.courses.length);
    const replacedItem = replacedSem.courses.find((c) => c.courseCode === chosen.courseCode);
    expect(replacedItem).toBeDefined();
    expect(replacedItem?.locked).toBe(true);
    expect(replacedRes.lockedAssignments[chosen.courseCode]).toBe(targetSem.term);
  });

  it("extracts locked non-enrolled planner courses so Degree Requirements reflects remaining credits accurately", () => {
    const lockedInputs = getLockedPlannedCourseInputs(
      realCourses,
      {
        locked_assignments: { "EE 3601": "Fall 2027", "EE 4231": "Fall 2027" },
        semesters: [
          {
            term: "Spring 2027",
            season: "Spring",
            year: 2027,
            courses: [
              // Already enrolled course should NOT be duplicated as locked
              { courseCode: "EE 4341", locked: true, alreadyEnrolled: true },
            ],
          },
          {
            term: "Fall 2027",
            season: "Fall",
            year: 2027,
            courses: [
              { courseCode: "EE 3601", locked: true, alreadyEnrolled: false },
              { courseCode: "EE 4231", locked: true, alreadyEnrolled: false },
              { courseCode: "EE 4951W", locked: false, alreadyEnrolled: false },
            ],
          },
        ],
      },
      "Fall 2025",
    );

    expect(lockedInputs.map((c) => c.course_code).sort()).toEqual(["EE 3601", "EE 4231"]);
    expect(lockedInputs.every((c) => c.status === "planned")).toBe(true);

    const baseEval = evaluateDegreeProgress(realCourses, "Fall 2025");
    const withLockedEval = evaluateDegreeProgress([...realCourses, ...lockedInputs], "Fall 2025");

    // EE 3601 (3 cr) + EE 4231 (3 cr) reduce remaining major credits from 21 to 15,
    // cover EE 3601 required slot, and cover Controls breadth area!
    expect(baseEval.majorCredits.remaining).toBe(21);
    expect(withLockedEval.majorCredits.remaining).toBe(15);
    expect(withLockedEval.outstandingSummary.missingRequiredCourses).not.toContain("EE 3601");
    expect(withLockedEval.outstandingSummary.remainingBreadthAreasNeeded).toBe(0);
  });

  it("includes empty Summer terms without auto-scheduling, allows moving/adding to Summer, and checks Summer offerings", () => {
    const prefs = {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 16,
      strategy: "balanced" as const,
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-07T18:00:00Z"),
    };
    const plan = generateGraduationPlan(realCourses, prefs);

    // Summer terms exist chronologically, with zero auto-scheduled courses
    const summerTerms = plan.semesters.filter((s) => s.season === "Summer");
    expect(summerTerms.length).toBeGreaterThanOrEqual(2);
    expect(summerTerms[0]?.term).toBe("Summer 2027");
    expect(summerTerms.every((s) => s.courses.length === 0)).toBe(true);

    // Verified Summer course vs unverified Summer course
    expect(getSummerOfferingStatus("EE 3025")).toBe("verified_summer");
    expect(getSummerOfferingStatus("EE 4231")).toBe("unverified_summer");

    // Addable courses for Summer 2027 show verified vs unverified summer status cleanly
    const summerOptions = getAddableCourseOptions({
      targetTerm: "Summer 2027",
      plan,
      existingCourses: realCourses,
    });
    expect(summerOptions.length).toBeGreaterThan(20);
    const add4231 = summerOptions.find((o) => o.courseCode === "EE 4231");
    expect(add4231?.summerOfferingStatus).toBe("unverified_summer");

    // User can manually add a course to Summer 2027 cleanly and lock it there
    const addedRes = addCourseToPlan(
      realCourses,
      plan.semesters,
      "EE 4231",
      "Summer 2027",
      prefs,
    );
    const summer27 = addedRes.plan.semesters.find((s) => s.term === "Summer 2027")!;
    expect(summer27.courses.some((c) => c.courseCode === "EE 4231" && c.locked)).toBe(true);
    expect(addedRes.lockedAssignments["EE 4231"]).toBe("Summer 2027");

    // Summer 2028 must remain available even after adding a course to Summer 2027
    const summer28 = addedRes.plan.semesters.find((s) => s.term === "Summer 2028");
    expect(summer28).toBeDefined();
    expect(summer28?.courses.length).toBe(0);

    // Even starting from a semester list that omitted empty Summer terms, adding to Summer 2027 keeps Summer 2028
    const strippedSemesters = plan.semesters.filter((s) => s.season !== "Summer");
    const restoredSummerRes = addCourseToPlan(
      realCourses,
      strippedSemesters,
      "EE 4231",
      "Summer 2027",
      prefs,
    );
    expect(restoredSummerRes.plan.semesters.some((s) => s.term === "Summer 2027")).toBe(true);
    expect(restoredSummerRes.plan.semesters.some((s) => s.term === "Summer 2028")).toBe(true);
  });

  it("supports max credits above 20 and reports totalCredits > 20 without marking feasible plan invalid", () => {
    const prefs = {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2028",
      maxCreditsPerSemester: 21,
      strategy: "balanced" as const,
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-07T18:00:00Z"),
    };
    const highCreditPlan = generateGraduationPlan(realCourses, prefs);
    expect(highCreditPlan.maxCreditsPerSemester).toBe(21);
    expect(highCreditPlan.isFeasible).toBe(true);
  });

  it("bulk-locks and unlocks all non-enrolled planned courses while preserving placements", () => {
    const prefs = {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 16,
      strategy: "balanced" as const,
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-07T18:00:00Z"),
    };
    const plan = generateGraduationPlan(realCourses, prefs);
    const lockRes = setPlanCoursesLockState(realCourses, plan.semesters, true, prefs);

    const plannedItems = lockRes.plan.semesters.flatMap((s) =>
      s.courses.filter((c) => !c.alreadyEnrolled),
    );
    expect(plannedItems.length).toBeGreaterThan(0);
    expect(plannedItems.every((c) => c.locked)).toBe(true);
    expect(Object.keys(lockRes.lockedAssignments).length).toBe(plannedItems.length);

    const unlockRes = setPlanCoursesLockState(
      realCourses,
      lockRes.plan.semesters,
      false,
      prefs,
    );
    const unlockedItems = unlockRes.plan.semesters.flatMap((s) =>
      s.courses.filter((c) => !c.alreadyEnrolled),
    );
    expect(unlockedItems.every((c) => !c.locked)).toBe(true);
    expect(Object.keys(unlockRes.lockedAssignments).length).toBe(0);
  });

  it("balances regular semester credit loads, credits CHEM 2301, and never suggests EE 4301 or AEM 4601 with only CSCI 1133", () => {
    const chEToEeCourses: StudentCourseInput[] = [
      { course_code: "CSCI 1001", title: "Computer Science Principles", credits: 4, grade: "T4", term: "Spring 2023", status: "completed", credit_source: "ap_exam" },
      { course_code: "BIOL 1009", title: "Biology", credits: 4, grade: "T4", term: "Spring 2024", status: "completed", credit_source: "ap_exam" },
      { course_code: "CHEM 1061", title: "Chemical Principles I", credits: 3, grade: "T5", term: "Spring 2024", status: "completed", credit_source: "ap_exam" },
      { course_code: "CHEM 1062", title: "Chemical Principles II", credits: 3, grade: "T5", term: "Spring 2024", status: "completed", credit_source: "ap_exam" },
      { course_code: "CHEM 1065", title: "Chem Principles Lab I", credits: 1, grade: "T5", term: "Spring 2024", status: "completed", credit_source: "ap_exam" },
      { course_code: "CHEM 1066", title: "Chem Principles Lab II", credits: 1, grade: "T5", term: "Spring 2024", status: "completed", credit_source: "ap_exam" },
      { course_code: "CSCI 1103", title: "Computer Science A", credits: 4, grade: "T4", term: "Spring 2024", status: "completed", credit_source: "ap_exam" },
      { course_code: "HIST 1031", title: "European History", credits: 3, grade: "T4", term: "Spring 2024", status: "completed", credit_source: "ap_exam" },
      { course_code: "HIST 1032", title: "European History", credits: 3, grade: "T4", term: "Spring 2024", status: "completed", credit_source: "ap_exam" },
      { course_code: "HIST 1999", title: "World History", credits: 3, grade: "T4", term: "Spring 2024", status: "completed", credit_source: "ap_exam" },
      { course_code: "ECON 1101", title: "Microeconomics", credits: 4, grade: "T5", term: "Spring 2025", status: "completed", credit_source: "ap_exam" },
      { course_code: "ECON 1102", title: "Macroeconomics", credits: 4, grade: "T5", term: "Spring 2025", status: "completed", credit_source: "ap_exam" },
      { course_code: "MATH 1271", title: "Calculus I", credits: 4, grade: "T5", term: "Spring 2025", status: "completed", credit_source: "ap_exam" },
      { course_code: "MATH 1272", title: "Calculus II", credits: 4, grade: "T5", term: "Spring 2025", status: "completed", credit_source: "ap_exam" },
      { course_code: "PHYS 1301W", title: "Physics I", credits: 4, grade: "T4", term: "Spring 2025", status: "completed", credit_source: "ap_exam" },
      { course_code: "CHEM 2301", title: "Organic Chemistry I", credits: 3, grade: "A", term: "Summer 2025", status: "completed", credit_source: "institutional" },
      { course_code: "BIOL 1805", title: "Nature of Life", credits: 1, grade: "S", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "BIOL 1951", title: "Foundations of Biology I", credits: 4, grade: "B", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CHEN 2001", title: "Material and Energy Balances", credits: 4, grade: "B+", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2263", title: "Multivariable Calc", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1302W", title: "Physics II", credits: 4, grade: "A-", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "BIOL 1806", title: "Nature of Life II", credits: 1, grade: "S", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "BIOL 1961", title: "Biology Lab I", credits: 2, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 2302", title: "Org Chem II", credits: 3, grade: "A-", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 4501", title: "Physical Chemistry I", credits: 3, grade: "A-", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "CHEN 3101", title: "ChEn Thermodynamics", credits: 4, grade: "A-", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2243", title: "Lin Alg & Diff Eqs", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 2311", title: "Organic Lab", credits: 4, grade: "IP", term: "Fall 2026", status: "in_progress", credit_source: "institutional" },
      { course_code: "CHEN 3005", title: "Transport Phenomena", credits: 4, grade: "IP", term: "Fall 2026", status: "in_progress", credit_source: "institutional" },
      { course_code: "CHEN 3102", title: "Reaction & Reactor", credits: 4, grade: "IP", term: "Fall 2026", status: "in_progress", credit_source: "institutional" },
      { course_code: "CHEN 3201", title: "Numerical Methods in ChEn", credits: 3, grade: "IP", term: "Fall 2026", status: "in_progress", credit_source: "institutional" },
      { course_code: "WRIT 1301", title: "University Writing", credits: 4, grade: "IP", term: "Fall 2026", status: "in_progress", credit_source: "institutional" },
      { course_code: "CHEN 3006", title: "Mass Trans and Sepn", credits: 4, grade: "IP", term: "Spring 2027", status: "in_progress", credit_source: "institutional" },
      { course_code: "CHEN 3401W", title: "Jr Chemical Engineering Lab", credits: 3, grade: "IP", term: "Spring 2027", status: "in_progress", credit_source: "institutional" },
      { course_code: "CHEN 3701", title: "Intro Biomolecular Eng", credits: 3, grade: "IP", term: "Spring 2027", status: "in_progress", credit_source: "institutional" },
      { course_code: "CSCI 1133", title: "Intro to Programming Concepts", credits: 4, grade: "IP", term: "Spring 2027", status: "in_progress", credit_source: "institutional" },
      { course_code: "EE 2015", title: "Signals, Circuits & Electronics", credits: 4, grade: "IP", term: "Spring 2027", status: "in_progress", credit_source: "institutional" },
    ];

    const plan = generateGraduationPlan(chEToEeCourses, {
      catalogYear: "Fall 2027",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 20,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      startAfterTerm: "Spring 2027",
    });

    expect(plan.isFeasible).toBe(true);

    const regularSemesters = plan.semesters.filter((s) => s.season !== "Summer");
    const regularCredits = regularSemesters.map((s) => s.totalCredits);
    const maxCr = Math.max(...regularCredits);
    const minCr = Math.min(...regularCredits);

    // No 20 vs 7 credit spikes — semesters should stay evenly balanced
    expect(maxCr - minCr).toBeLessThanOrEqual(4);

    // Check totalCredits matches summed course credits and no unfulfilled prereqs or EE 4301 / AEM 4601
    for (const sem of plan.semesters) {
      const summed = Number(sem.courses.reduce((s, c) => s + c.credits, 0).toFixed(2));
      expect(sem.totalCredits).toBe(summed);
      for (const c of sem.courses) {
        expect(c.prerequisitesMet).toBe(true);
        expect(c.courseCode).not.toBe("EE 4301");
        expect(c.courseCode).not.toBe("AEM 4601");
      }
    }

    // CHEM 2301 + 2302 + 4501 (9 earned) + CHEM 2311 (3/4 IP) must fill the 12-credit additional cap
    expect(plan.prePlanEvaluation.outstandingSummary.remainingTechElectiveCreditsNeeded).toBe(22);
    expect(plan.prePlanEvaluation.outstandingSummary.remainingAdditionalTechElectiveCap).toBe(0);
  });

  it("supports async option loading cleanly for Replace and Add popups matching sync output", async () => {
    const plan = generateGraduationPlan(realCourses, {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 16,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-09T12:00:00Z"),
    });

    const targetSem = plan.semesters.find((s) =>
      s.courses.some((c) => !c.alreadyEnrolled && !c.isPlaceholder),
    )!;
    const targetCourse = targetSem.courses.find((c) => !c.alreadyEnrolled && !c.isPlaceholder)!;

    const syncReplace = getEligibleReplacementOptions({
      targetCourseCode: targetCourse.courseCode,
      targetTerm: targetSem.term,
      plan,
      existingCourses: realCourses,
    });
    const asyncReplace = await getEligibleReplacementOptionsAsync({
      targetCourseCode: targetCourse.courseCode,
      targetTerm: targetSem.term,
      plan,
      existingCourses: realCourses,
    });
    expect(asyncReplace.map((o) => o.courseCode)).toEqual(
      syncReplace.map((o) => o.courseCode),
    );

    const syncAdd = getAddableCourseOptions({
      targetTerm: targetSem.term,
      plan,
      existingCourses: realCourses,
    });
    const asyncAdd = await getAddableCourseOptionsAsync({
      targetTerm: targetSem.term,
      plan,
      existingCourses: realCourses,
    });
    expect(asyncAdd.slice(0, 40).map((o) => o.courseCode)).toEqual(
      syncAdd.slice(0, 40).map((o) => o.courseCode),
    );
  });

  it("locks and unlocks all planned courses within a single target semester without affecting other terms", () => {
    const prefs = {
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 16,
      strategy: "balanced" as const,
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-09T12:00:00Z"),
    };
    const plan = generateGraduationPlan(realCourses, prefs);
    const lockableTerms = plan.semesters.filter((s) =>
      s.courses.some((c) => !c.alreadyEnrolled),
    );
    expect(lockableTerms.length).toBeGreaterThanOrEqual(2);

    const firstTerm = lockableTerms[0];
    const secondTerm = lockableTerms[1];

    const lockedFirst = setPlanCoursesLockState(
      realCourses,
      plan.semesters,
      true,
      prefs,
      firstTerm.term,
    );
    const lockedSem1 = lockedFirst.plan.semesters.find((s) => s.term === firstTerm.term)!;
    const untouchSem2 = lockedFirst.plan.semesters.find((s) => s.term === secondTerm.term)!;
    expect(lockedSem1.courses.filter((c) => !c.alreadyEnrolled).every((c) => c.locked)).toBe(true);
    expect(untouchSem2.courses.filter((c) => !c.alreadyEnrolled).some((c) => c.locked)).toBe(false);

    // Now lock second term too, then unlock ONLY the first term
    const lockedBoth = setPlanCoursesLockState(
      realCourses,
      lockedFirst.plan.semesters,
      true,
      { ...prefs, lockedAssignments: lockedFirst.lockedAssignments },
      secondTerm.term,
    );
    const unlockedFirstOnly = setPlanCoursesLockState(
      realCourses,
      lockedBoth.plan.semesters,
      false,
      { ...prefs, lockedAssignments: lockedBoth.lockedAssignments },
      firstTerm.term,
    );
    const afterUnlockSem1 = unlockedFirstOnly.plan.semesters.find((s) => s.term === firstTerm.term)!;
    const afterKeepSem2 = unlockedFirstOnly.plan.semesters.find((s) => s.term === secondTerm.term)!;
    expect(afterUnlockSem1.courses.filter((c) => !c.alreadyEnrolled).some((c) => c.locked)).toBe(false);
    expect(afterKeepSem2.courses.filter((c) => !c.alreadyEnrolled).every((c) => c.locked)).toBe(true);
  });

  it("notifies when user profile interests cause an invalid graduation plan and advises removing them", () => {
    const csCourses: StudentCourseInput[] = [
      "CSE 1001", "MATH 1271", "MATH 1272", "CSCI 1133", "CSCI 1933", "CSCI 2011",
      "CSCI 2021", "CSCI 2033", "CSCI 2041", "CSCI 3081W", "CSCI 4041", "CSCI 4061",
      "CSCI 4011", "CSCI 3923", "CHEM 1061", "CHEM 1065", "PHYS 1301W", "PHYS 1302W",
      "STAT 3021", "ARTS 1001", "GEOG 1403", "ECON 1101", "ENGL 1001W", "BIOL 1009",
      "BBE 1002", "HIST 1301", "WRIT 1301",
    ].map((code) => ({
      course_code: code,
      credits:
        code === "CSE 1001" || code === "CHEM 1065"
          ? 1
          : code === "CHEM 1061" ||
              code === "ARTS 1001" ||
              code === "BBE 1002" ||
              code === "HIST 1301" ||
              code === "CSCI 3923" ||
              code === "STAT 3021"
            ? 3
            : 4,
      grade: "A",
      term: "Fall 2025",
      status: "completed" as const,
      credit_source: "institutional" as const,
    }));

    const withoutInterests = generateGraduationPlan(csCourses, {
      programCode: "019627107",
      catalogYear: "Fall 2025",
      targetGradTerm: "Fall 2027",
      maxCreditsPerSemester: 12,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-09T12:00:00Z"),
    });
    expect(withoutInterests.interestConflict).toBeUndefined();

    const withInterests = generateGraduationPlan(csCourses, {
      programCode: "019627107",
      catalogYear: "Fall 2025",
      targetGradTerm: "Fall 2027",
      maxCreditsPerSemester: 12,
      strategy: "balanced",
      careerInterests: ["energy-sustainability"],
      favoriteSubjects: ["Wind", "Solar", "Biomass", "BBE"],
      dislikedSubjects: ["Algorithms", "Machine", "Systems", "Computer"],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-09T12:00:00Z"),
    });

    expect(withInterests.isFeasible).toBe(false);
    expect(withInterests.interestConflict).toBeDefined();
    expect(withInterests.interestConflict?.message).toMatch(/interests/i);
    expect(withInterests.interestConflict?.message).toMatch(/remove/i);
    expect(withInterests.feasibilityNotes[0]).toBe(withInterests.interestConflict?.message);
  });

  it("does not report The Environment as missing when RPJ, Civic Life & Ethics, Tech & Society, and Global Perspectives are all planned", () => {
    const corePlanned = [
      { courseCode: "ARTS 1001", credits: 3 },
      { courseCode: "PHIL 1003W", credits: 4 },
      { courseCode: "BBE 1002", credits: 3 },
      { courseCode: "ECON 1101", credits: 4 },
      { courseCode: "BIOL 1009", credits: 4 },
      { courseCode: "CHEM 1061", credits: 3 },
      { courseCode: "HIST 1301W", credits: 3 },
      { courseCode: "ENGL 1001W", credits: 4 },
      { courseCode: "MATH 1271", credits: 4 },
    ];
    const plan = generateGraduationPlan(
      [],
      {
        catalogYear: "Fall 2025",
        targetGradTerm: "Spring 2030",
        maxCreditsPerSemester: 18,
        strategy: "balanced",
        careerInterests: [],
        favoriteSubjects: [],
        dislikedSubjects: [],
        excludedCourses: [],
        lockedAssignments: Object.fromEntries(corePlanned.map((c) => [c.courseCode, "Spring 2027"])),
        referenceDate: new Date("2026-12-09T12:00:00Z"),
      },
    );

    expect(
      plan.feasibilityNotes.some((n) => /Environment/i.test(n)),
    ).toBe(false);
    expect(plan.postPlanEvaluation.outstandingSummary.missingLibEdAreas).toHaveLength(0);

    // Replacing Civic Life & Ethics (PHIL 1003W) with either AFRO 3125W (CLE) or GEOG 1403 (Env) is valid without LibEd gaps
    const termWithPhil =
      plan.semesters.find((s) => s.courses.some((c) => c.courseCode === "PHIL 1003W"))?.term ??
      "Spring 2027";
    const swaps = getEligibleReplacementOptions({
      targetCourseCode: "PHIL 1003W",
      targetTerm: termWithPhil,
      plan,
      existingCourses: [],
    });
    const afro = swaps.find((s) => s.courseCode === "AFRO 3125W");
    const geog = swaps.find((s) => s.courseCode === "GEOG 1403");
    expect(afro?.advisoryNotes.some((n) => /Leaves LibEd open/i.test(n))).toBe(false);
    expect(geog?.advisoryNotes.some((n) => /Leaves LibEd open/i.test(n))).toBe(false);
  });
});
