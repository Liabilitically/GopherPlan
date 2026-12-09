import { describe, expect, it } from "vitest";
import {
  CSE_MAJORS,
  DEFAULT_PROGRAM_CODE,
  detectProgramCodeFromApasHeader,
  formatProgramSelectionKey,
  parseProgramSelectionKey,
} from "@/data/cse-majors";
import { getCseProgramSpec } from "@/data/cse-program-specs";
import { evaluateDegreeProgress, type StudentCourseInput } from "@/lib/degree-engine/evaluator";
import { generateGraduationPlan, resolveStudentPlan } from "@/lib/planner/solver";
import { getEligibleReplacementOptions } from "@/lib/planner/replacements";
import { arePrerequisitesMet, getCatalogCourse } from "@/lib/catalog";

describe("Multi-Major UMN CSE Catalog, Evaluator & Planner", () => {
  it("lists 20 official UMN CSE majors with valid specs and selection keys", () => {
    expect(CSE_MAJORS.length).toBe(20);
    expect(CSE_MAJORS.some((m) => m.programCode === DEFAULT_PROGRAM_CODE)).toBe(true);

    for (const major of CSE_MAJORS) {
      const key = formatProgramSelectionKey(major.programCode, major.defaultSubplanId);
      const parsed = parseProgramSelectionKey(key);
      expect(parsed.programCode).toBe(major.programCode);
      if (major.programCode !== DEFAULT_PROGRAM_CODE) {
        const spec = getCseProgramSpec(major.programCode);
        expect(spec).toBeDefined();
        expect(spec!.requirementGroups.length).toBeGreaterThan(2);
      }
    }
  });

  it("auto-detects program codes from APAS headers", () => {
    expect(detectProgramCodeFromApasHeader("PROGRAM CODE: 1026400217")).toBe("026421707");
    expect(detectProgramCodeFromApasHeader("PROGRAM CODE: 1019600271")).toBe("019627107");
    expect(detectProgramCodeFromApasHeader("Computer Science B.S.")).toBe("019627107");
    expect(detectProgramCodeFromApasHeader("Mechanical Engineering B.M.E.")).toBe("052822207");
  });

  it("evaluates and plans across every non-EE CSE major without violating prereqs or credit caps", () => {
    const starterCourses: StudentCourseInput[] = [
      { course_code: "MATH 1271", title: "Calculus I", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1272", title: "Calculus II", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1301W", title: "Physics I", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "WRIT 1301", title: "University Writing", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CSE 1001", title: "First-Year Experience", credits: 1, grade: "S", term: "Fall 2025", status: "completed", credit_source: "institutional" },
    ];

    for (const major of CSE_MAJORS) {
      if (major.programCode === DEFAULT_PROGRAM_CODE) continue;

      const evalRes = evaluateDegreeProgress(starterCourses, "Fall 2026", {
        programCode: major.programCode,
        subplanId: major.defaultSubplanId,
      });
      expect(evalRes.programCode).toBe(major.programCode);
      expect(evalRes.totalDegreeCredits.earned).toBe(17);

      const plan = generateGraduationPlan(starterCourses, {
        programCode: major.programCode,
        subplanId: major.defaultSubplanId,
        catalogYear: "Fall 2026",
        targetGradTerm: "Spring 2030",
        maxCreditsPerSemester: 18,
        strategy: "balanced",
        careerInterests: [],
        favoriteSubjects: [],
        dislikedSubjects: [],
        excludedCourses: [],
        lockedAssignments: {},
        startAfterTerm: "Spring 2026",
      });

      expect(plan.programCode).toBe(major.programCode);
      expect(plan.semesters.filter((s) => s.season !== "Summer").length).toBeGreaterThanOrEqual(6);

      const plannedItems = plan.semesters.flatMap((s) => s.courses);
      expect(plannedItems.length).toBeGreaterThan(10);

      for (const sem of plan.semesters) {
        if (sem.season === "Summer") continue;
        expect(sem.totalCredits).toBeLessThanOrEqual(18);
        for (const c of sem.courses) {
          expect(c.prerequisitesMet).toBe(true);
        }
      }
    }
  });

  it("builds a complete Computer Science B.S. (019627107) plan with balanced loads and valid swaps", () => {
    const csCourses: StudentCourseInput[] = [
      { course_code: "MATH 1271", title: "Calculus I", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1272", title: "Calculus II", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "CSCI 1133", title: "Intro to Programming Concepts", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CSCI 1933", title: "Algorithms and Data Structures", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1301W", title: "Physics I", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "WRIT 1301", title: "University Writing", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CSE 1001", title: "First-Year Experience", credits: 1, grade: "S", term: "Fall 2025", status: "completed", credit_source: "institutional" },
    ];

    const plan = generateGraduationPlan(csCourses, {
      programCode: "019627107",
      catalogYear: "Fall 2026",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 17,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      startAfterTerm: "Spring 2026",
    });

    const codes = new Set(plan.semesters.flatMap((s) => s.courses.map((c) => c.courseCode)));
    // Core CSCI classes must be planned
    expect(codes.has("CSCI 2011")).toBe(true);
    expect(codes.has("CSCI 2041")).toBe(true);
    expect(codes.has("CSCI 4041")).toBe(true);
    expect(codes.has("CSCI 4061")).toBe(true);

    // CSCI 4041 requires CSCI 2011 prior; verify semester ordering
    const flatIdx = new Map<string, number>();
    plan.semesters.forEach((s, idx) => {
      for (const c of s.courses) flatIdx.set(c.courseCode, idx);
    });
    expect(flatIdx.get("CSCI 2011")!).toBeLessThan(flatIdx.get("CSCI 4041")!);
    expect(flatIdx.get("CSCI 2021") ?? flatIdx.get("EE 2361")!).toBeLessThan(flatIdx.get("CSCI 4061")!);

    // Verify balanced loads across non-Summer terms
    const regCredits = plan.semesters.filter((s) => s.season !== "Summer").map((s) => s.totalCredits);
    expect(Math.max(...regCredits) - Math.min(...regCredits)).toBeLessThanOrEqual(4);

    // Check swap replacement options for an elective course in the CS plan
    const targetSem = plan.semesters.find(
      (s) => s.season !== "Summer" && s.courses.some((c) => !c.isPlaceholder),
    )!;
    const targetCourse = targetSem.courses.find((c) => !c.isPlaceholder)!;
    const swaps = getEligibleReplacementOptions({
      targetCourseCode: targetCourse.courseCode,
      targetTerm: targetSem.term,
      plan,
      existingCourses: csCourses,
    });
    expect(swaps.length).toBeGreaterThan(0);

    // Also verify merged catalog has non-EE courses cleanly loaded without touching EE
    expect(getCatalogCourse("CSCI 4041")).toBeDefined();
    expect(getCatalogCourse("ME 3331")).toBeDefined();
    expect(getCatalogCourse("AEM 3031")).toBeDefined();
    expect(getCatalogCourse("EE 4301")?.prerequisites_ast.some((c) => c.anyOf.includes("CSCI 1133"))).toBe(false);
  });

  it("supports Mathematics sub-plans (No Sub-Plan vs Financial & Actuarial Mathematics)", () => {
    const actCourses: StudentCourseInput[] = [
      { course_code: "MATH 1271", title: "Calc I", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1272", title: "Calc II", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "ECON 1101", title: "Microeconomics", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
    ];
    const evalAct = evaluateDegreeProgress(actCourses, "Fall 2026", {
      programCode: "052027207",
      subplanId: "financial-and-actuarial-mathematics",
    });
    expect(evalAct.categories.some((c) => /Financial and Actuarial/i.test(c.title))).toBe(true);
    expect(evalAct.categories.some((c) => /Mathematical Biology/i.test(c.title))).toBe(false);
  });

  it("matches base prerequisite variants like PHYS 1302W for PHYS 1302", () => {
    const res = arePrerequisitesMet(
      "CHEN 2001",
      new Set(["CHEM 1071", "MATH 2374", "PHYS 1302W"]),
      new Set(),
    );
    expect(res.met).toBe(true);
    expect(res.missingStrict).toHaveLength(0);
    expect(res.missingConcurrent).toHaveLength(0);
  });

  it("credits completed ARTS 1001 for Arts/Humanities, starts in Spring 2027, and rejects non-prereq Full Match swaps", () => {
    const dec2026 = new Date("2026-12-08T22:59:00-06:00");
    const courses: StudentCourseInput[] = [
      { course_code: "ARTS 1001", title: "Introduction to Contemporary Art and Theory", credits: 3, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional", applied_requirements: ["Arts/Humanities"] },
      { course_code: "CHEM 1071", title: "Chemistry I", credits: 3, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1065", title: "Chemistry I Lab", credits: 1, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1371", title: "Calculus I", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1372", title: "Calculus II", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1301W", title: "Physics I", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2374", title: "Multivariable Calc", credits: 4, grade: "IP", term: "Fall 2026", status: "in_progress", credit_source: "institutional" },
      { course_code: "EE 1301", title: "Computing", credits: 4, grade: null, term: "Spring 2027", status: "in_progress", credit_source: "institutional" },
    ];

    const ev = evaluateDegreeProgress(courses, "Fall 2026", {
      programCode: "016021407",
    });
    expect(ev.outstandingSummary.missingLibEdAreas.some((a) => a.id === "le-arts")).toBe(false);

    const chEnPlan = generateGraduationPlan(courses, {
      programCode: "016021407",
      catalogYear: "Fall 2026",
      targetGradTerm: "Spring 2029",
      maxCreditsPerSemester: 18,
      strategy: "balanced",
      careerInterests: [],
      favoriteSubjects: [],
      dislikedSubjects: [],
      excludedCourses: [],
      lockedAssignments: {},
      referenceDate: dec2026,
    });

    // Starts from actual upcoming semester (Spring 2027 in Dec 2026), never skips to Fall 2027
    expect(chEnPlan.semesters[0]?.term).toBe("Spring 2027");
    // ARTS 1001 is already completed so it must not be suggested again
    const plannedCodes = chEnPlan.semesters.flatMap((s) => s.courses.map((c) => c.courseCode));
    expect(plannedCodes).not.toContain("ARTS 1001");
    expect(chEnPlan.postPlanEvaluation.outstandingSummary.missingLibEdAreas.some((a) => a.id === "le-arts")).toBe(false);

    // Stale Fall 2027 saved plan must automatically regenerate to start at Spring 2027
    const resolved = resolveStudentPlan(
      courses,
      {
        target_grad_term: "Spring 2029",
        semesters: [{ term: "Fall 2027", season: "Fall", year: 2027, courses: [] }],
      },
      {
        programCode: "016021407",
        catalogYear: "Fall 2026",
        targetGradTerm: "Spring 2029",
        maxCreditsPerSemester: 18,
        strategy: "balanced",
        careerInterests: [],
        favoriteSubjects: [],
        dislikedSubjects: [],
        excludedCourses: [],
        lockedAssignments: {},
        referenceDate: dec2026,
      },
    );
    expect(resolved.semesters[0]?.term).toBe("Spring 2027");

    // Replacing PHYS 1302W when CHEN 2001 in a later semester depends solely on PHYS 1302/1302W has 0 full-matches
    const physSem = chEnPlan.semesters.find((s) =>
      s.courses.some((c) => c.courseCode === "PHYS 1302W"),
    );
    const chenSem = chEnPlan.semesters.find((s) =>
      s.courses.some((c) => c.courseCode === "CHEN 2001"),
    );
    expect(physSem).toBeDefined();
    expect(chenSem).toBeDefined();
    const swaps = getEligibleReplacementOptions({
      targetCourseCode: "PHYS 1302W",
      targetTerm: physSem!.term,
      plan: chEnPlan,
      existingCourses: courses,
    });
    const fullMatches = swaps.filter((s) => s.matchLevel === "exact_fit");
    expect(fullMatches).toHaveLength(0);
  });
});
