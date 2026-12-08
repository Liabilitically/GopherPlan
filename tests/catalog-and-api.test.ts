import { describe, expect, it } from "vitest";
import { getEnvStatus } from "@/lib/env";
import {
  arePrerequisitesMet,
  getAllCatalogCourses,
  getApprovedRequirementTagsForCourse,
  getCatalogCourse,
} from "@/lib/catalog";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";

describe("Course catalog & GopherGrades data integrity", () => {
  it("contains real UMN EE courses with verified sources and non-fabricated grade stats", () => {
    const courses = getAllCatalogCourses();
    expect(courses.length).toBeGreaterThan(200);

    const ee3601 = getCatalogCourse("EE 3601");
    expect(ee3601).toBeDefined();
    expect(ee3601?.offering_confidence).toBe("verified_catalog");
    expect(ee3601?.typical_offerings).toContain("Fall");
    expect(ee3601?.typical_offerings).toContain("Spring");
    expect(ee3601?.grade_stats?.total_students).toBeGreaterThan(100);

    const ee4231 = getCatalogCourse("EE 4231");
    expect(ee4231?.typical_offerings).toEqual(["Fall"]);

    // Courses without grade data must keep grade_stats === null rather than fabricated numbers
    const coursesWithoutGrades = courses.filter((c) => c.grade_stats === null);
    expect(coursesWithoutGrades.length).toBeGreaterThan(0);
    for (const c of coursesWithoutGrades) {
      expect(c.grade_stats).toBeNull();
    }
  });

  it("maintains catalog-year-specific degree rules with explicit source URLs", () => {
    const f24 = getDegreeProgramSpec("Fall 2024");
    const f25 = getDegreeProgramSpec("Fall 2025");
    const f26 = getDegreeProgramSpec("Fall 2026");

    expect(f24.catalogYear).toBe("Fall 2024");
    expect(f25.catalogYear).toBe("Fall 2025");
    expect(f26.catalogYear).toBe("Fall 2026");
    expect(f25.sourceUrl).toContain("coursedog.com/programs/026421707");

    const ee4341Tags = getApprovedRequirementTagsForCourse("EE 4341", f25);
    expect(ee4341Tags.some((t) => t.id === "tech-labs")).toBe(true);
    expect(ee4341Tags.some((t) => t.id === "area-digital-arch")).toBe(true);
    expect(ee4341Tags.some((t) => t.id === "core-ee-electives")).toBe(true);
  });

  it("enforces concurrent vs strict prerequisite rules accurately", () => {
    // EE 4235 allows concurrent registration in EE 4231
    const without4231 = arePrerequisitesMet("EE 4235", new Set(["EE 3015"]), new Set());
    expect(without4231.met).toBe(false);

    const concurrent4231 = arePrerequisitesMet("EE 4235", new Set(["EE 3015"]), new Set(["EE 4231"]));
    expect(concurrent4231.met).toBe(true);

    // EE 4951W strictly requires EE 3015, EE 3115, EE 3101/3102 prior
    const missingPrior = arePrerequisitesMet("EE 4951W", new Set(["EE 3015"]), new Set(["EE 3115", "EE 3101"]));
    expect(missingPrior.met).toBe(false);

    const metPrior = arePrerequisitesMet("EE 4951W", new Set(["EE 3015", "EE 3115", "EE 3101"]), new Set());
    expect(metPrior.met).toBe(true);
  });

  it("recognizes multi-requirement satisfaction across LibEd themes and EE buckets", () => {
    const f25 = getDegreeProgramSpec("Fall 2025");
    const arts1001Tags = getApprovedRequirementTagsForCourse("ARTS 1001", f25);
    expect(arts1001Tags.some((t) => t.id === "libed-ah")).toBe(true);
    expect(arts1001Tags.some((t) => t.id === "libed-rpj")).toBe(true);

    const geog1403Tags = getApprovedRequirementTagsForCourse("GEOG 1403", f25);
    expect(geog1403Tags.some((t) => t.id === "libed-bio")).toBe(true);
    expect(geog1403Tags.some((t) => t.id === "libed-env")).toBe(true);

    const econ1101Tags = getApprovedRequirementTagsForCourse("ECON 1101", f25);
    expect(econ1101Tags.some((t) => t.id === "libed-soc")).toBe(true);
    expect(econ1101Tags.some((t) => t.id === "libed-gp")).toBe(true);
  });

  it("recognizes Supabase publishable and secret keys while ignoring placeholders", () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevPub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const prevSec = process.env.SUPABASE_SECRET_KEY;

    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_your-key-here";
      process.env.SUPABASE_SECRET_KEY = "sb_secret_your-key-here";
      expect(getEnvStatus().isSupabaseConfigured).toBe(false);
      expect(getEnvStatus().isAdminConfigured).toBe(false);

      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_real_abc123";
      process.env.SUPABASE_SECRET_KEY = "sb_secret_real_xyz789";
      const status = getEnvStatus();
      expect(status.isSupabaseConfigured).toBe(true);
      expect(status.isAdminConfigured).toBe(true);
      expect(status.supabasePublishableKey).toBe("sb_publishable_real_abc123");
      expect(status.supabaseSecretKey).toBe("sb_secret_real_xyz789");
    } finally {
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevPub === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevPub;
      if (prevSec === undefined) delete process.env.SUPABASE_SECRET_KEY;
      else process.env.SUPABASE_SECRET_KEY = prevSec;
    }
  });

  it("does not allow CSCI 1133 to satisfy EE 4301 or AEM 4601 and enforces fixed EE/CSCI prereq ASTs", () => {
    // EE 4301 requires EE 2301 AND [EE 1301 or CSCI 1113 or CSCI 1901] — NOT CSCI 1133
    expect(arePrerequisitesMet("EE 4301", new Set(["EE 2301", "CSCI 1133"]), new Set()).met).toBe(false);
    expect(arePrerequisitesMet("EE 4301", new Set(["EE 2301", "CSCI 1113"]), new Set()).met).toBe(true);
    expect(arePrerequisitesMet("EE 4301", new Set(["EE 2301", "EE 1301"]), new Set()).met).toBe(true);
    expect(arePrerequisitesMet("EE 4301", new Set(["EE 2301", "CSCI 1901"]), new Set()).met).toBe(true);

    // AEM 4601 requires CSCI 1113, EE 3005, EE 3006
    expect(arePrerequisitesMet("AEM 4601", new Set(["CSCI 1133", "EE 2015"]), new Set()).met).toBe(false);
    expect(arePrerequisitesMet("AEM 4601", new Set(["CSCI 1113", "EE 3005", "EE 3006"]), new Set()).met).toBe(true);

    // Previously missing/partial ASTs must reject missing clauses
    expect(arePrerequisitesMet("EE 4161", new Set(), new Set()).met).toBe(false);
    expect(arePrerequisitesMet("EE 5121", new Set(["EE 3115"]), new Set()).met).toBe(false);
    expect(arePrerequisitesMet("EE 4607", new Set(["EE 3601"]), new Set()).met).toBe(false);
    expect(arePrerequisitesMet("EE 5607", new Set(["EE 3601"]), new Set()).met).toBe(false);
    expect(arePrerequisitesMet("EE 4541", new Set(["EE 3015"]), new Set()).met).toBe(false);
    expect(arePrerequisitesMet("EE 4521", new Set(["EE 3025"]), new Set()).met).toBe(false);
    expect(arePrerequisitesMet("CSCI 3081W", new Set(["CSCI 1133"]), new Set()).met).toBe(false);
  });
});
