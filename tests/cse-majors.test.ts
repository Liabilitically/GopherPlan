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

    // Replacing PHYS 1302W before CHEN 2001 rejects non-Physics-II courses from Full Match
    // (only genuine UMN Physics II equivalents accepted by CHEN 2001 qualify), and replacing
    // single-prereq CHEN 2001 before CHEN 3101 yields 0 Full Matches.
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
    expect(fullMatches.every((s) => ["PHYS 1222", "PHYS 1402V"].includes(s.courseCode))).toBe(
      true,
    );
  });

  it("returns 0 Full Match swaps when replacing single-prerequisite CHEN 2001 before CHEN 3101", () => {
    const courses: StudentCourseInput[] = [
      { course_code: "CHEM 1071", credits: 3, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1065", credits: 1, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1371", credits: 4, grade: "A", term: "Fall 2025", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1372", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1301W", credits: 4, grade: "A", term: "Spring 2026", status: "completed", credit_source: "institutional" },
    ];
    const chEnPlan = generateGraduationPlan(courses, {
      programCode: "016021407",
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
    const chenSem = chEnPlan.semesters.find((s) =>
      s.courses.some((c) => c.courseCode === "CHEN 2001"),
    );
    expect(chenSem).toBeDefined();
    const chenSwaps = getEligibleReplacementOptions({
      targetCourseCode: "CHEN 2001",
      targetTerm: chenSem!.term,
      plan: chEnPlan,
      existingCourses: courses,
    });
    expect(chenSwaps.filter((s) => s.matchLevel === "exact_fit")).toHaveLength(0);
  });

  it("ensures every CSE major and sub-plan displays non-empty options on all incomplete requirement leaves", () => {
    for (const major of CSE_MAJORS) {
      const subplanIds = major.subplans.length > 0 ? major.subplans.map((s) => s.id) : [null];
      for (const subId of subplanIds) {
        const ev = evaluateDegreeProgress([], "Fall 2026", {
          programCode: major.programCode,
          subplanId: subId,
        });
        const deadLeaves: string[] = [];
        const walk = (node: (typeof ev.categories)[number]) => {
          const hasChildren = Boolean(node.children && node.children.length > 0);
          if (
            !hasChildren &&
            node.status !== "complete" &&
            node.eligibleOptions.length === 0 &&
            node.category !== "university"
          ) {
            deadLeaves.push(`${major.programCode}:${subId ?? "default"} -> ${node.title}`);
          }
          if (node.children?.length === 1 && node.children[0].title === node.title) {
            deadLeaves.push(`Duplicate wrapper: ${major.programCode} -> ${node.title}`);
          }
          node.children?.forEach(walk);
        };
        ev.categories.forEach(walk);
        expect(deadLeaves).toEqual([]);
      }
    }
  });

  it("allocates overlapping Civil Engineering and CompE elective pools cleanly without starving sub-requirements", () => {
    const ceElectiveCourses: StudentCourseInput[] = [
      { course_code: "CSE 4996", credits: 2, grade: null, term: "Fall 2028", status: "planned", credit_source: "institutional" },
      { course_code: "CEGE 4211", credits: 4, grade: null, term: "Fall 2028", status: "planned", credit_source: "institutional" },
      { course_code: "CEGE 4502", credits: 3, grade: null, term: "Fall 2028", status: "planned", credit_source: "institutional" },
      { course_code: "CEGE 5211", credits: 4, grade: null, term: "Fall 2028", status: "planned", credit_source: "institutional" },
      { course_code: "CSE 4896", credits: 2, grade: null, term: "Spring 2029", status: "planned", credit_source: "institutional" },
      { course_code: "CEGE 4121", credits: 3, grade: null, term: "Spring 2029", status: "planned", credit_source: "institutional" },
      { course_code: "CEGE 4160", credits: 1, grade: null, term: "Spring 2029", status: "planned", credit_source: "institutional" },
      { course_code: "CEGE 4301", credits: 3, grade: null, term: "Spring 2029", status: "planned", credit_source: "institutional" },
      { course_code: "CEGE 4512", credits: 3, grade: null, term: "Spring 2029", status: "planned", credit_source: "institutional" },
      { course_code: "CEGE 4563", credits: 3, grade: null, term: "Spring 2029", status: "planned", credit_source: "institutional" },
    ];

    const ceEval = evaluateDegreeProgress(ceElectiveCourses, "Fall 2026", {
      programCode: "018021607",
    });
    const electivesCat = ceEval.categories.find((c) => c.id === "efzOEKma")!;
    expect(electivesCat.status).toBe("in_progress");

    const ceCore = electivesCat.children?.find((n) => n.title === "CE Core Electives");
    const ceNum = electivesCat.children?.find((n) => n.title === "CE Numerical Methods Electives");
    const ceTech = electivesCat.children?.find((n) => n.title === "CE Technical Electives");
    expect(ceCore?.status).toBe("in_progress");
    expect(ceCore?.satisfiedBy.some((c) => c.course_code === "CEGE 4211")).toBe(true);
    expect(ceNum?.status).toBe("in_progress");
    expect(ceNum?.satisfiedBy.some((c) => c.course_code === "CEGE 4121")).toBe(true);
    expect(ceTech?.status).toBe("in_progress");

    // Verify CEGE 4401 prerequisite cleanup (no phantom "IN 3401" course)
    const cege4401 = getCatalogCourse("CEGE 4401");
    expect(
      cege4401?.prerequisites_ast.some((cl) => cl.anyOf.includes("CEGE 3401")),
    ).toBe(true);
    expect(
      cege4401?.prerequisites_ast.some((cl) => cl.anyOf.some((c) => c.startsWith("IN "))),
    ).toBe(false);

    // Computer Engineering Breadth & Depth satisfies with 5 courses across 4 of 7 specialty areas
    const compEBreadth: StudentCourseInput[] = [
      { course_code: "EE 5393", credits: 3, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 5351", credits: 3, grade: "A", term: "Fall 2026", status: "completed", credit_source: "institutional" },
      { course_code: "EE 4231", credits: 4, grade: "A", term: "Spring 2027", status: "completed", credit_source: "institutional" },
      { course_code: "EE 4501", credits: 3, grade: "A", term: "Spring 2027", status: "completed", credit_source: "institutional" },
      { course_code: "CSCI 4115", credits: 4, grade: "A", term: "Spring 2027", status: "completed", credit_source: "institutional" },
    ];
    const compEEval = evaluateDegreeProgress(compEBreadth, "Fall 2026", {
      programCode: "018326107",
    });
    const breadthNode = compEEval.categories
      .find((c) => c.id === "RWXN5T4H")
      ?.children?.find((n) => n.id === "3q6L9oKX")
      ?.children?.find((n) => n.id === "DoHVBYZJ");
    expect(breadthNode?.status).toBe("complete");
  });

  it("enforces 4 of 5 Designated Themes (RPJ required) for ALL CSE majors across evaluator and planner", () => {
    const fourThemesInclRpj: StudentCourseInput[] = [
      { course_code: "ARTS 1001", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // Arts + RPJ
      { course_code: "PHIL 1003W", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // CLE
      { course_code: "BBE 1002", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // TS
      { course_code: "ECON 1101", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // Soc + GP
      { course_code: "BIOL 1009", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // Bio
      { course_code: "CHEM 1061", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // Phys
      { course_code: "HIST 1301W", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // Hist
      { course_code: "ENGL 1001W", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // Lit
      { course_code: "MATH 1271", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // Math
    ];

    const fourWithoutRpj: StudentCourseInput[] = [
      { course_code: "GEOG 1403", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // Env
      { course_code: "PHIL 1003W", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // CLE
      { course_code: "BBE 1002", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // TS
      { course_code: "ECON 1101", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // GP
    ];

    for (const major of CSE_MAJORS) {
      const ev4 = evaluateDegreeProgress(fourThemesInclRpj, "Fall 2026", {
        programCode: major.programCode,
      });
      expect(ev4.outstandingSummary.missingLibEdAreas, `${major.name} missing LibEd`).toHaveLength(0);
      const envNode = ev4.categories
        .find((c) => c.id === "lib-ed-writing")
        ?.children?.find((n) => n.id === "le-env");
      expect(envNode?.isOptional, `${major.name} ENV should be optional`).toBe(true);
      expect(envNode?.status, `${major.name} ENV should be complete/waived`).toBe("complete");

      const evNoRpj = evaluateDegreeProgress(fourWithoutRpj, "Fall 2026", {
        programCode: major.programCode,
      });
      expect(
        evNoRpj.outstandingSummary.missingLibEdAreas.some((a) => a.id === "le-rpj"),
        `${major.name} must require RPJ`,
      ).toBe(true);
    }

    // Also verify planner across multiple non-EE majors does not add or flag The Environment when RPJ + CLE + TS + GP are completed
    for (const code of ["019627107", "018021607", "052527107"]) {
      const plan = generateGraduationPlan(fourThemesInclRpj, {
        programCode: code,
        catalogYear: "Fall 2026",
        targetGradTerm: "Spring 2030",
        maxCreditsPerSemester: 18,
        strategy: "balanced",
        careerInterests: [],
        favoriteSubjects: [],
        dislikedSubjects: [],
        excludedCourses: [],
        lockedAssignments: {},
        referenceDate: new Date("2026-12-09T12:00:00Z"),
      });
      expect(plan.postPlanEvaluation.outstandingSummary.missingLibEdAreas).toHaveLength(0);
      expect(plan.feasibilityNotes.some((n) => /Environment/i.test(n))).toBe(false);
    }
  });
});
