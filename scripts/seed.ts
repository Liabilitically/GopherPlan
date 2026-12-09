import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import coursesData from "../src/data/umn-ee-courses.json";
import { UMN_EE_CATALOG_VERSIONS } from "../src/data/umn-ee-catalog-rules";
import { getAllCseProgramSpecs } from "../src/data/cse-program-specs";
import { getAllCatalogCourses } from "../src/lib/catalog";

function loadEnvFile(filename: string) {
  const full = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(full)) return;
  for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (
  !url ||
  !secretKey ||
  url.startsWith("your-") ||
  secretKey.startsWith("your-") ||
  secretKey === "sb_secret_your-key-here"
) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in environment (.env.local).",
  );
  process.exit(1);
}

const supabase = createClient(url, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  console.log("Seeding Gradpath catalog to Supabase...");

  const { data: university, error: uniErr } = await supabase
    .from("universities")
    .upsert(
      {
        slug: "umn-tc",
        name: "University of Minnesota Twin Cities",
        campus: "Twin Cities",
        location: "Minneapolis & St. Paul, MN",
        catalog_base_url: "https://umtc.catalog.prod.coursedog.com/",
      },
      { onConflict: "slug" },
    )
    .select("id")
    .single();

  if (uniErr || !university) {
    throw new Error(`University seed failed: ${uniErr?.message}`);
  }

  for (const [catalogYear, spec] of Object.entries(UMN_EE_CATALOG_VERSIONS)) {
    const { data: program, error: progErr } = await supabase
      .from("degree_programs")
      .upsert(
        {
          university_id: university.id,
          program_code: spec.programCode,
          college: spec.college,
          name: `${spec.majorName} ${spec.degreeType}`,
          degree_type: spec.degreeType,
          catalog_year: catalogYear,
          total_credits_required: spec.thresholds.totalDegreeCredits,
          major_credits_required: spec.thresholds.majorCredits,
          min_umn_credits: spec.thresholds.minUmnCredits,
          min_upper_division_major_credits: spec.thresholds.minUpperDivisionMajorCredits,
          min_tech_gpa: spec.thresholds.minTechnicalGpa,
          min_overall_gpa: spec.thresholds.minOverallGpa,
          source_url: spec.sourceUrl,
          rules_json: spec,
          is_active: true,
        },
        { onConflict: "university_id,program_code,catalog_year" },
      )
      .select("id")
      .single();

    if (progErr || !program) {
      throw new Error(`Program seed failed (${catalogYear}): ${progErr?.message}`);
    }

    // Seed explicit requirement-course mappings for auditability
    const mappings: Array<{
      program_id: string;
      requirement_node_id: string;
      course_code: string;
      source_url: string;
      notes: string | null;
    }> = [];

    for (const grp of [...spec.admissionRequirements, ...spec.foundationalMathScience]) {
      for (const path of grp.paths) {
        for (const code of path) {
          mappings.push({
            program_id: program.id,
            requirement_node_id: grp.id,
            course_code: code,
            source_url: spec.sourceUrl,
            notes: grp.label,
          });
        }
      }
    }

    for (const slot of spec.requiredEeCourses.requiredSlots) {
      for (const code of slot.acceptedCodes) {
        mappings.push({
          program_id: program.id,
          requirement_node_id: slot.id,
          course_code: code,
          source_url: spec.requiredEeCourses.sourceUrl,
          notes: slot.name,
        });
      }
    }

    for (const code of spec.technicalElectives.labRequirement.approvedLabCourses) {
      mappings.push({
        program_id: program.id,
        requirement_node_id: spec.technicalElectives.labRequirement.id,
        course_code: code,
        source_url: spec.technicalElectives.labRequirement.sourceUrl,
        notes: "Approved EE Laboratory Course",
      });
    }

    for (const area of spec.technicalElectives.breadthAndDepth.specialtyAreas) {
      for (const code of area.courses) {
        mappings.push({
          program_id: program.id,
          requirement_node_id: area.id,
          course_code: code,
          source_url: spec.technicalElectives.breadthAndDepth.sourceUrl,
          notes: area.name,
        });
      }
    }

    const dedupMap = new Map<string, (typeof mappings)[number]>();
    for (const m of mappings) {
      dedupMap.set(`${m.program_id}:${m.requirement_node_id}:${m.course_code}`, m);
    }

    const mappingRows = [...dedupMap.values()];
    const { error: mapErr } = await supabase
      .from("requirement_course_mappings")
      .upsert(mappingRows, { onConflict: "program_id,requirement_node_id,course_code" });
    if (mapErr) {
      throw new Error(`Requirement mappings seed failed: ${mapErr.message}`);
    }
  }

  // Also seed all 19 additional official UMN CSE majors across catalog years
  const allCseSpecs = getAllCseProgramSpecs();
  for (const cseSpec of allCseSpecs) {
    for (const catalogYear of ["Fall 2024", "Fall 2025", "Fall 2026"]) {
      const keys = cseSpec.subplans.length > 0
        ? [cseSpec.programCode, ...cseSpec.subplans.map((sp) => `${cseSpec.programCode}:${sp.id}`)]
        : [cseSpec.programCode];
      for (const progKey of keys) {
        const subId = progKey.includes(":") ? progKey.split(":")[1] : cseSpec.defaultSubplanId;
        const subLabel = subId ? cseSpec.subplans.find((s) => s.id === subId)?.label : null;
        const { error: progErr } = await supabase.from("degree_programs").upsert(
          {
            university_id: university.id,
            program_code: progKey,
            college: cseSpec.college,
            name: subLabel ? `${cseSpec.displayName} — ${subLabel}` : cseSpec.displayName,
            degree_type: cseSpec.degreeType,
            catalog_year: catalogYear,
            total_credits_required: cseSpec.thresholds.totalDegreeCredits,
            major_credits_required: cseSpec.thresholds.majorCredits,
            min_umn_credits: cseSpec.thresholds.minUmnCredits,
            min_upper_division_major_credits: cseSpec.thresholds.minUpperDivisionMajorCredits,
            min_tech_gpa: cseSpec.thresholds.minTechnicalGpa,
            min_overall_gpa: cseSpec.thresholds.minOverallGpa,
            source_url: cseSpec.sourceUrl,
            rules_json: cseSpec,
            is_active: true,
          },
          { onConflict: "university_id,program_code,catalog_year" },
        );
        if (progErr) {
          throw new Error(`CSE Program seed failed (${progKey} ${catalogYear}): ${progErr.message}`);
        }
      }
    }
  }

  const allMergedCourses = getAllCatalogCourses();
  for (let i = 0; i < allMergedCourses.length; i += 100) {
    const batch = allMergedCourses.slice(i, i + 100);
    const { data: upCourses, error: cErr } = await supabase
      .from("courses")
      .upsert(
        batch.map((c) => ({
          university_id: university.id,
          code: c.code,
          department: c.department,
          course_number: c.course_number,
          title: c.title,
          description: c.description,
          credits_min: c.credits_min,
          credits_max: c.credits_max,
          prerequisites_raw: c.prerequisites_raw,
          prerequisites_ast: c.prerequisites_ast,
          typical_offerings: c.typical_offerings,
          offering_confidence: c.offering_confidence,
          is_writing_intensive: c.is_writing_intensive,
          lib_ed_tags: (c.lib_ed_tags ?? []).filter(
            (t): t is string => typeof t === "string" && Boolean(t.trim()),
          ),
          career_tags: c.career_tags,
          source: c.source,
          coursedog_url: c.coursedog_url,
          last_verified_at: c.last_verified_at,
        })),
        { onConflict: "university_id,code" },
      )
      .select("id, code");
    if (cErr) {
      throw new Error(`Course batch upsert failed: ${cErr.message}`);
    }
    const idByCode = new Map((upCourses ?? []).map((r) => [r.code, r.id]));
    const gradeBatch = batch
      .filter((c) => c.grade_stats && idByCode.has(c.code))
      .map((c) => ({
        course_id: idByCode.get(c.code)!,
        source: c.grade_stats!.source,
        total_students: c.grade_stats!.total_students,
        grade_distribution: c.grade_stats!.grade_distribution,
        most_common_grade: c.grade_stats!.most_common_grade,
        a_rate: c.grade_stats!.a_rate,
        pass_rate: c.grade_stats!.pass_rate,
        avg_gpa: c.grade_stats!.avg_gpa,
        observed_seasons: c.grade_stats!.observed_seasons ?? [],
        last_verified_at: c.last_verified_at,
      }));
    if (gradeBatch.length > 0) {
      const { error: gErr } = await supabase
        .from("course_grade_stats")
        .upsert(gradeBatch, { onConflict: "course_id" });
      if (gErr) throw new Error(`Grade stats batch upsert failed: ${gErr.message}`);
    }
  }

  await supabase.from("admin_import_logs").insert({
    import_type: "multi_major_umn_cse_seed",
    records_processed: allMergedCourses.length,
    notes: `Seeded ${allCseSpecs.length + 1} UMN CSE majors & ${allMergedCourses.length} catalog courses`,
  });

  console.log(
    `Seed complete: ${allCseSpecs.length + 1} CSE majors and ${allMergedCourses.length} courses (${coursesData.length} EE with GopherGrades).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
