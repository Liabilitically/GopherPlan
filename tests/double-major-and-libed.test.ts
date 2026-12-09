import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROGRAM_CODE,
  formatDualProgramSelectionKey,
  parseDualProgramSelectionKey,
} from "@/data/cse-majors";
import { getAllCatalogCourses, getCatalogCourse } from "@/lib/catalog";
import type { StudentCourseInput } from "@/lib/degree-engine/evaluator";
import {
  addCourseToPlan,
  generateGraduationPlan,
  getLockedPlannedCourseInputs,
  replaceCourseInPlan,
  setPlanCoursesLockState,
} from "@/lib/planner/solver";
import { getEligibleReplacementOptions } from "@/lib/planner/replacements";

describe("Complete UMN CLE LibEd Catalog & Replacement Support", () => {
  it("loads all 12 UMN CLE LibEd CSV categories into the catalog", () => {
    const allCourses = getAllCatalogCourses();
    expect(allCourses.length).toBeGreaterThanOrEqual(3200);

    const requiredSamples: Array<[string, RegExp]> = [
      ["AAS 3301", /arts\/humanities/i],
      ["AFRO 3125W", /civic life and ethics/i],
      ["AFRO 1023W", /literature/i],
      ["BA 2551", /mathematical thinking/i],
      ["BIOL 1001", /biological sciences/i],
      ["CEGE 1501", /physical sciences/i],
      ["AGRO 1103", /environment/i],
      ["AFRO 1012", /social sciences/i],
      ["ARTH 3315", /technology and society/i],
      ["AAS 3862", /historical perspectives/i],
      ["AAS 1101", /race, power, and justice/i],
      ["AAS 3601W", /global perspectives/i],
    ];

    for (const [code, regex] of requiredSamples) {
      const course = getCatalogCourse(code);
      expect(course, `Expected ${code} in catalog`).toBeDefined();
      expect(
        course?.lib_ed_tags.some((tag) => regex.test(tag)),
        `Expected ${code} to match ${regex}`,
      ).toBe(true);
    }
  });

  it("fast-computes LibEd replacement candidates from CSV catalog including Arts/Humanities and Civic Life & Ethics", () => {
    const courses: StudentCourseInput[] = [
      { course_code: "MATH 1371", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1372", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1301W", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1302W", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "CSCI 1113", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "WRIT 1301", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
    ];

    const plan = generateGraduationPlan(courses, {
      programCode: DEFAULT_PROGRAM_CODE,
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2030",
      maxCreditsPerSemester: 20,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-09T12:00:00Z"),
    });

    // Find a LibEd slot matching Arts/Humanities (either ARTS 1001 or LIBED AH)
    const artsSem = plan.semesters.find((s) =>
      s.courses.some((c) => c.courseCode === "ARTS 1001" || c.courseCode === "LIBED AH"),
    );
    expect(artsSem).toBeDefined();
    const targetArtCode =
      artsSem!.courses.find((c) => c.courseCode === "ARTS 1001" || c.courseCode === "LIBED AH")!
        .courseCode;

    const start = Date.now();
    const options = getEligibleReplacementOptions({
      targetCourseCode: targetArtCode,
      targetTerm: artsSem!.term,
      plan,
      existingCourses: courses,
    });
    const elapsedMs = Date.now() - start;

    expect(elapsedMs).toBeLessThan(1500);
    // Should include newly imported CSV courses for Arts/Humanities (e.g. AAS 3301 / AAS 3341)
    expect(options.some((o) => o.courseCode === "AAS 3301")).toBe(true);
    expect(options.some((o) => o.courseCode === "AAS 3341")).toBe(true);

    // Also test replacing a manually added Civic Life & Ethics course (PHIL 1003W)
    const targetTerm = plan.semesters.find((s) => s.season !== "Summer")!.term;
    const withCle = addCourseToPlan(courses, plan.semesters, "PHIL 1003W", targetTerm, {
      programCode: DEFAULT_PROGRAM_CODE,
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 20,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-09T12:00:00Z"),
    });

    const cleSwaps = getEligibleReplacementOptions({
      targetCourseCode: "PHIL 1003W",
      targetTerm,
      plan: withCle.plan,
      existingCourses: courses,
    });
    expect(cleSwaps.some((o) => o.courseCode === "AFRO 3125W")).toBe(true);
  });
});

describe("Double Major Key Encoding, Graduation Planning & Evaluation", () => {
  it("encodes and parses primary + secondary program selection keys safely", () => {
    const dualKey = formatDualProgramSelectionKey(
      "013428907",
      "biomechanics",
      "019627107",
      null,
    );
    expect(dualKey).toBe("013428907:biomechanics+019627107");

    const parsed = parseDualProgramSelectionKey(dualKey);
    expect(parsed.programCode).toBe("013428907");
    expect(parsed.subplanId).toBe("biomechanics");
    expect(parsed.secondaryProgramCode).toBe("019627107");
    expect(parsed.secondarySubplanId).toBeNull();

    // Collapses identical primary and secondary codes to single major
    const dedup = formatDualProgramSelectionKey("026421707", null, "026421707", null);
    expect(dedup).toBe("026421707");
    expect(parseDualProgramSelectionKey(dedup).secondaryProgramCode).toBeNull();
  });

  it("plans Electrical Engineering + Computer Science double major into one non-duplicate, prereq-valid schedule", () => {
    const completedAndIp: StudentCourseInput[] = [
      { course_code: "CSE 1001", credits: 1, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1371", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1372", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1301W", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1302W", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1061", credits: 3, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1065", credits: 1, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "WRIT 1301", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CSCI 1133", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CSCI 1933", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 1301", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2373", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2374", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 2015", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 2301", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "ARTS 1001", credits: 3, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "GEOG 1403", credits: 4, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "ECON 1101", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "ENGL 1001W", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "BIOL 1009", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "BBE 1002", credits: 3, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
    ];

    const plan = generateGraduationPlan(completedAndIp, {
      programCode: DEFAULT_PROGRAM_CODE,
      subplanId: null,
      secondaryProgramCode: "019627107",
      secondarySubplanId: null,
      catalogYear: "Fall 2025",
      targetGradTerm: "Fall 2029",
      maxCreditsPerSemester: 18,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: new Date("2026-12-09T12:00:00Z"),
    });

    expect(plan.programCode).toBe(DEFAULT_PROGRAM_CODE);
    expect(plan.secondaryProgramCode).toBe("019627107");
    expect(plan.secondaryPostPlanEvaluation).toBeDefined();
    expect(plan.isFeasible).toBe(true);
    expect(plan.postPlanEvaluation.outstandingSummary.missingRequiredCourses).toEqual([]);
    expect(
      plan.secondaryPostPlanEvaluation?.outstandingSummary.missingRequiredCourses,
    ).toEqual([]);

    const seenCodes = new Set<string>();
    for (const sem of plan.semesters) {
      expect(sem.totalCredits).toBeLessThanOrEqual(18);
      for (const c of sem.courses) {
        expect(seenCodes.has(c.courseCode), `Duplicate course ${c.courseCode}`).toBe(false);
        seenCodes.add(c.courseCode);
        if (!c.isPlaceholder) {
          expect(c.prerequisitesMet, `${c.courseCode} in ${sem.term} missing prereq`).toBe(true);
        }
      }
    }

    // Core courses from BOTH EE and CS should be present
    expect(seenCodes.has("EE 4951W")).toBe(true);
    expect(seenCodes.has("EE 3015")).toBe(true);
    expect(seenCodes.has("CSCI 4041")).toBe(true);
    expect(seenCodes.has("CSCI 4061")).toBe(true);
    expect(seenCodes.has("CSCI 3081W")).toBe(true);

    // Lock all and extract locked inputs across BOTH majors
    const lockedRes = setPlanCoursesLockState(completedAndIp, plan.semesters, true, {
      programCode: DEFAULT_PROGRAM_CODE,
      secondaryProgramCode: "019627107",
      catalogYear: "Fall 2025",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 18,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
    });
    expect(lockedRes.plan.secondaryProgramCode).toBe("019627107");
    expect(lockedRes.plan.secondaryPostPlanEvaluation).toBeDefined();

    const lockedInputs = getLockedPlannedCourseInputs(
      completedAndIp,
      { locked_assignments: lockedRes.lockedAssignments, semesters: lockedRes.plan.semesters },
      "Fall 2025",
      DEFAULT_PROGRAM_CODE,
      "019627107",
    );
    const csci4061Locked = lockedInputs.find((c) => c.course_code === "CSCI 4061");
    expect(csci4061Locked).toBeDefined();
    expect(
      csci4061Locked?.applied_requirements?.some((r) => /Computer Science/i.test(r)),
    ).toBe(true);

    // Replace works seamlessly while preserving secondary evaluation
    const eeTerm = plan.semesters.find((s) =>
      s.courses.some((c) => c.courseCode === "EE 4501" || c.courseCode === "CSCI 4041"),
    );
    expect(eeTerm).toBeDefined();
    const targetToSwap = eeTerm!.courses.find((c) => !c.alreadyEnrolled && !c.isPlaceholder)!;
    const swaps = getEligibleReplacementOptions({
      targetCourseCode: targetToSwap.courseCode,
      targetTerm: eeTerm!.term,
      plan,
      existingCourses: completedAndIp,
    });
    expect(swaps.length).toBeGreaterThan(0);

    const replaced = replaceCourseInPlan(
      completedAndIp,
      plan.semesters,
      targetToSwap.courseCode,
      swaps[0].courseCode,
      eeTerm!.term,
      {
        programCode: DEFAULT_PROGRAM_CODE,
        secondaryProgramCode: "019627107",
        catalogYear: "Fall 2025",
        targetGradTerm: "Spring 2029",
        maxCreditsPerSemester: 18,
        strategy: "balanced",
        careerInterests: [],
        favoriteSubjects: [],
        dislikedSubjects: [],
        excludedCourses: [],
        lockedAssignments: {},
      },
    );
    expect(replaced.plan.secondaryProgramCode).toBe("019627107");
    expect(replaced.plan.secondaryPostPlanEvaluation).toBeDefined();
  }, 15000);
});
