import { describe, expect, it } from "vitest";
import { parseApasPages } from "@/lib/apas/parser";
import { evaluateDegreeProgress, type StudentCourseInput } from "@/lib/degree-engine/evaluator";
import { SANITIZED_UMN_EE_APAS_PAGES } from "./fixtures/sanitized-umn-ee-apas";

describe("Deterministic UMN EE Degree Requirement Engine", () => {
  it("reproduces the real 11-page APAS credit counts and remaining requirements to exact decimal precision", () => {
    const audit = parseApasPages(SANITIZED_UMN_EE_APAS_PAGES);
    const allCourses: StudentCourseInput[] = [
      ...audit.completed_courses,
      ...audit.in_progress_courses,
      ...audit.flagged_courses,
    ];

    const evalResult = evaluateDegreeProgress(allCourses, audit.catalog_year);

    // Exact match with APAS Page 1 & Page 5 & Page 7 & Page 9
    expect(evalResult.totalDegreeCredits.earned).toBe(116);
    expect(evalResult.totalDegreeCredits.inProgress).toBe(33);
    expect(evalResult.totalDegreeCredits.remaining).toBe(0);

    expect(evalResult.majorCredits.earned).toBe(50);
    expect(evalResult.majorCredits.inProgress).toBe(33);
    expect(evalResult.majorCredits.remaining).toBe(21);

    expect(evalResult.upperDivisionMajorCredits.earned).toBe(2);
    expect(evalResult.upperDivisionMajorCredits.inProgress).toBe(29);
    expect(evalResult.upperDivisionMajorCredits.remaining).toBe(0);

    expect(evalResult.outstandingSummary.missingRequiredCourses).toEqual([
      "EE 3601",
      "EE 4951W",
    ]);
    expect(evalResult.outstandingSummary.honorsProjectActive).toBe(true);
    expect(evalResult.outstandingSummary.remainingLabCoursesNeeded).toBe(0);
    expect(evalResult.outstandingSummary.remainingCoreEeCreditsNeeded).toBe(12);
    expect(evalResult.outstandingSummary.remainingTechElectiveCreditsNeeded).toBe(18);
    expect(evalResult.outstandingSummary.remainingBreadthAreasNeeded).toBe(1);
    expect(evalResult.outstandingSummary.needsDepthCourse).toBe(true);
    expect(evalResult.outstandingSummary.missingAdmissionGroups).toHaveLength(0);
    expect(evalResult.outstandingSummary.missingFoundationalGroups).toHaveLength(0);
    expect(evalResult.outstandingSummary.missingLibEdAreas).toHaveLength(0);
    expect(evalResult.outstandingSummary.remainingTotalWiCount).toBe(0);
  });

  it("handles a lower-division-complete student with several remaining required courses & labs", () => {
    const lowerDivCourses: StudentCourseInput[] = [
      { course_code: "CSE 1001", credits: 1, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1371", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 1372", credits: 4, grade: "A-", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2373", credits: 4, grade: "B+", status: "completed", credit_source: "institutional" },
      { course_code: "MATH 2374", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1061", credits: 3, grade: "B", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 1065", credits: 1, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1301W", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 1302W", credits: 4, grade: "A-", status: "completed", credit_source: "institutional" },
      { course_code: "PHYS 2503", credits: 4, grade: "B+", status: "completed", credit_source: "institutional" },
      { course_code: "EE 1301", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "EE 2015", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "EE 2301", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "WRIT 1301", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
    ];

    const evalResult = evaluateDegreeProgress(lowerDivCourses, "Fall 2025");
    expect(evalResult.outstandingSummary.missingAdmissionGroups).toHaveLength(0);
    expect(evalResult.outstandingSummary.missingFoundationalGroups).toHaveLength(0);
    expect(evalResult.outstandingSummary.missingRequiredCourses).toEqual([
      "EE 2115",
      "EE 2361",
      "EE 3015",
      "EE 3101",
      "EE 3115",
      "EE 3161",
      "EE 3025",
      "EE 3601",
      "EE 3951W",
      "EE 4951W",
    ]);
    // Without Honors Project, requires 2 EE lab courses!
    expect(evalResult.outstandingSummary.honorsProjectActive).toBe(false);
    expect(evalResult.outstandingSummary.remainingLabCoursesNeeded).toBe(2);
    expect(evalResult.outstandingSummary.remainingTechElectiveCreditsNeeded).toBe(34);
    expect(evalResult.outstandingSummary.remainingCoreEeCreditsNeeded).toBe(22);
    expect(evalResult.outstandingSummary.remainingBreadthAreasNeeded).toBe(4);
    expect(evalResult.outstandingSummary.needsDepthCourse).toBe(true);
  });

  it("excludes transfer AP W courses from UMN Writing Intensive and recognizes AP/transfer credits", () => {
    const apTransferCourses: StudentCourseInput[] = [
      { course_code: "PHYS 1301W", credits: 4, grade: "T4", status: "completed", credit_source: "ap_exam" },
      { course_code: "MATH 1271", credits: 4, grade: "T5", status: "completed", credit_source: "ap_exam" },
      { course_code: "WRIT 1301", credits: 4, grade: "T5", status: "completed", credit_source: "ap_exam" },
    ];

    const evalResult = evaluateDegreeProgress(apTransferCourses, "Fall 2025", {
      studentIsTransfer: true,
    });
    // AP PHYS 1301W satisfies Physics I admission, NOT Writing Intensive!
    expect(evalResult.outstandingSummary.remainingTotalWiCount).toBe(4);
    expect(evalResult.outstandingSummary.remainingUpperDivWiCount).toBe(2);
    expect(evalResult.outstandingSummary.missingFirstYearExperience).toBe(false);
  });

  it("does not count failed/withdrawn or in-progress courses as completed", () => {
    const courses: StudentCourseInput[] = [
      { course_code: "EE 2015", credits: 4, grade: "W", status: "needs_review", credit_source: "institutional" },
      { course_code: "EE 2301", credits: 4, grade: null, status: "in_progress", credit_source: "institutional" },
    ];
    const evalResult = evaluateDegreeProgress(courses, "Fall 2025");
    expect(evalResult.totalDegreeCredits.earned).toBe(0);
    expect(evalResult.totalDegreeCredits.inProgress).toBe(4);
    expect(evalResult.ambiguousCourses).toHaveLength(1);
    const ee2015Admission = evalResult.categories
      .find((c) => c.id === "admission-requirements")
      ?.children?.find((n) => n.id === "adm-ee2015");
    expect(ee2015Admission?.status).toBe("incomplete");
    const ee2301Admission = evalResult.categories
      .find((c) => c.id === "admission-requirements")
      ?.children?.find((n) => n.id === "adm-ee2301");
    expect(ee2301Admission?.status).toBe("in_progress");
  });

  it("prevents single Honors/Co-op courses from counting unless BOTH courses are taken", () => {
    const singleHonors: StudentCourseInput[] = [
      { course_code: "EE 4981H", credits: 2, grade: "A", status: "completed", credit_source: "institutional" },
    ];
    const evalResult = evaluateDegreeProgress(singleHonors, "Fall 2025");
    expect(evalResult.outstandingSummary.honorsProjectActive).toBe(false);
    expect(evalResult.outstandingSummary.remainingLabCoursesNeeded).toBe(2);
    expect(evalResult.outstandingSummary.remainingTechElectiveCreditsNeeded).toBe(34);
  });

  it("evaluates multi-requirement LibEd satisfaction from catalog tags without double-counting equivalent EE/CSCI pairs", () => {
    const multiReqCourses: StudentCourseInput[] = [
      { course_code: "ARTS 1001", credits: 3, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "GEOG 1403", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "ECON 1101", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
      // Equivalent pair: only 1 should count toward Core EE & Tech Electives (4 cr total, not 8 cr)
      { course_code: "EE 4363", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
      { course_code: "CSCI 4203", credits: 4, grade: "A", status: "completed", credit_source: "institutional" },
    ];

    const evalResult = evaluateDegreeProgress(multiReqCourses, "Fall 2025");
    const libEdCategory = evalResult.categories.find((c) => c.id === "lib-ed-writing");
    const leArts = libEdCategory?.children?.find((n) => n.id === "le-arts");
    const leRpj = libEdCategory?.children?.find((n) => n.id === "le-rpj");
    const leBio = libEdCategory?.children?.find((n) => n.id === "le-bio");
    const leEnv = libEdCategory?.children?.find((n) => n.id === "le-env");
    const leSoc = libEdCategory?.children?.find((n) => n.id === "le-soc");
    const leGp = libEdCategory?.children?.find((n) => n.id === "le-gp");

    expect(leArts?.status).toBe("complete");
    expect(leRpj?.status).toBe("complete");
    expect(leBio?.status).toBe("complete");
    expect(leEnv?.status).toBe("complete");
    expect(leSoc?.status).toBe("complete");
    expect(leGp?.status).toBe("complete");

    // 4 credits earned in Core 4xxx/5xxx EE (not 8)
    expect(evalResult.outstandingSummary.remainingCoreEeCreditsNeeded).toBe(18);
  });

  it("explains why MGMT 3001 is excluded when MOT 4001 already uses 2/4 BUS/LAW/ENT credits (whole-course cap)", () => {
    const audit = parseApasPages(SANITIZED_UMN_EE_APAS_PAGES);
    const evalWithBoth = evaluateDegreeProgress(
      [...audit.completed_courses, ...audit.in_progress_courses],
      audit.catalog_year,
    );

    // SANITIZED_UMN_EE_APAS_PAGES already has completed MOT 4001 (2 cr) AND MGMT 3001 (3 cr):
    // 2 + 3 = 5 > 4 BUS/LAW/ENT cap, matching APAS p.5/8/11 where MOT 4001 counts and MGMT 3001 is Non-applicable.
    const addlNode = evalWithBoth.categories
      .find((c) => c.id === "tech-elective-program")
      ?.children?.find((c) => c.id === "tech-additional");

    expect(addlNode?.satisfiedBy.some((i) => i.course_code === "MOT 4001")).toBe(true);
    expect(addlNode?.satisfiedBy.some((i) => i.course_code === "MGMT 3001")).toBe(false);
    expect(evalWithBoth.unappliedMajorElectives["MGMT 3001"]).toContain("Business/Law/Entrepreneurship limit");
    expect(addlNode?.notes.some((n) => n.includes("MGMT 3001"))).toBe(false);

    // If MGMT 3001 (3 cr) is taken WITHOUT MOT 4001 (or as the only BUS/LAW/ENT course), it counts cleanly!
    const withoutMot = [...audit.completed_courses, ...audit.in_progress_courses].filter(
      (c) => c.course_code !== "MOT 4001",
    );
    const evalMgmtAlone = evaluateDegreeProgress(withoutMot, audit.catalog_year);
    const addlAlone = evalMgmtAlone.categories
      .find((c) => c.id === "tech-elective-program")
      ?.children?.find((c) => c.id === "tech-additional");
    expect(addlAlone?.satisfiedBy.some((i) => i.course_code === "MGMT 3001")).toBe(true);
    expect(addlAlone?.earnedCredits).toBe(3);
    expect(evalMgmtAlone.unappliedMajorElectives["MGMT 3001"]).toBeUndefined();
  });

  it("counts AP Computer Science Principles toward Technology and Society (and Mathematical Thinking) even when Transfer WI note is present", () => {
    const courses: StudentCourseInput[] = [
      {
        course_code: "CSCI 1001",
        title: "AP COMPUTER SCIENCE PRINCIPLES",
        credits: 4,
        grade: "T4",
        term: "Spring 2024",
        status: "completed",
        credit_source: "ap_exam",
        applied_requirements: ["Transfer Courses That Do Not Count as Writing Intensive"],
      },
    ];
    const evalResult = evaluateDegreeProgress(courses, "Fall 2025");
    const libEdCategory = evalResult.categories.find((c) => c.id === "lib-ed-writing");
    const leTs = libEdCategory?.children?.find((n) => n.id === "le-ts");
    const leMath = libEdCategory?.children?.find((n) => n.id === "le-math");

    expect(leTs?.status).toBe("complete");
    expect(leTs?.satisfiedBy.some((i) => i.course_code === "CSCI 1001")).toBe(true);
    expect(leMath?.status).toBe("complete");
    expect(evalResult.outstandingSummary.missingLibEdAreas.some((a) => a.id === "le-ts")).toBe(false);
  });

  it("caps Additional Approved Technical Electives at 12 credits with partial IP credit (CHEM 2301/2302/4501 + CHEM 2311)", () => {
    const courses: StudentCourseInput[] = [
      { course_code: "CHEM 2301", title: "Organic Chemistry I", credits: 3, grade: "A", term: "Summer 2025", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 2302", title: "Organic Chemistry II", credits: 3, grade: "A-", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 4501", title: "Intro to Thermo, Kin, Stat Mec", credits: 3, grade: "A-", term: "Spring 2026", status: "completed", credit_source: "institutional" },
      { course_code: "CHEM 2311", title: "Organic Lab", credits: 4, grade: "IP", term: "Fall 2026", status: "in_progress", credit_source: "institutional" },
    ];
    const evalResult = evaluateDegreeProgress(courses, "Fall 2027");
    const techCat = evalResult.categories.find((c) => c.category === "tech_electives");
    const addlNode = techCat?.children?.find((n) => n.id === "tech-additional");

    expect(addlNode?.earnedCredits).toBe(9);
    expect(addlNode?.inProgressCredits).toBe(3);
    expect(evalResult.outstandingSummary.remainingAdditionalTechElectiveCap).toBe(0);
    expect(evalResult.outstandingSummary.remainingTechElectiveCreditsNeeded).toBe(22);
    expect(evalResult.unappliedMajorElectives["CHEM 2311"]).toBeUndefined();
  });

  it("satisfies Designated Themes with 4 of 5 incl. RPJ (e.g., RPJ + CLE + TS + GP without Environment) across EE and CSE", () => {
    // User's exact scenario: RPJ, Civic Life & Ethics, Technology & Society, Global Perspectives
    const themesCourses: StudentCourseInput[] = [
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

    for (const prog of [undefined, "019627107"]) {
      const ev = evaluateDegreeProgress(themesCourses, "Fall 2025", prog ? { programCode: prog } : {});
      expect(ev.outstandingSummary.missingLibEdAreas).toHaveLength(0);
      const libEdCat = ev.categories.find((c) => c.id === "lib-ed-writing");
      const leEnv = libEdCat?.children?.find((n) => n.id === "le-env");
      const leCle = libEdCat?.children?.find((n) => n.id === "le-cle");
      expect(leCle?.status).toBe("complete");
      expect(leEnv?.isOptional).toBe(true);
      expect(leEnv?.status).toBe("complete");
    }

    // Conversely, 4 non-RPJ themes WITHOUT Race, Power, and Justice must still require RPJ
    const withoutRpj: StudentCourseInput[] = [
      { course_code: "GEOG 1403", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // Env
      { course_code: "PHIL 1003W", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // CLE
      { course_code: "BBE 1002", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // TS
      { course_code: "ECON 1101", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // GP
    ];
    const missingRpjEval = evaluateDegreeProgress(withoutRpj, "Fall 2025");
    expect(missingRpjEval.outstandingSummary.missingLibEdAreas.some((a) => a.id === "le-rpj")).toBe(
      true,
    );
  });

  it("recognizes legacy/alternate CLE tag variants and W/H/V suffix base-course LibEd tags", () => {
    const legacyVariantCourses: StudentCourseInput[] = [
      { course_code: "PLPA 1001", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // Environment Theme
      { course_code: "WRIT 3266", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // CLE - C/PE
      { course_code: "HIST 1462", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // International Perspect Theme
      { course_code: "GEOG 1426", credits: 4, grade: "A", status: "completed", credit_source: "institutional" }, // CLE - PHYS SCI/L
      { course_code: "IDSC 3001H", credits: 3, grade: "A", status: "completed", credit_source: "institutional" }, // Inherits TS from IDSC 3001
    ];
    const ev = evaluateDegreeProgress(legacyVariantCourses, "Fall 2025");
    const children = ev.categories.find((c) => c.id === "lib-ed-writing")?.children ?? [];
    expect(children.find((n) => n.id === "le-env")?.status).toBe("complete");
    expect(children.find((n) => n.id === "le-cle")?.status).toBe("complete");
    expect(children.find((n) => n.id === "le-gp")?.status).toBe("complete");
    expect(children.find((n) => n.id === "le-phys")?.status).toBe("complete");
    expect(children.find((n) => n.id === "le-ts")?.status).toBe("complete");
  });
});
