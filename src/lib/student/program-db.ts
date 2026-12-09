import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  DEFAULT_PROGRAM_CODE,
  formatProgramSelectionKey,
  getCseMajorSummary,
  parseProgramSelectionKey,
} from "@/data/cse-majors";
import { getCseProgramSpec } from "@/data/cse-program-specs";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";

export async function ensureProgramRecordId(
  rawProgramKey?: string | null,
  catalogYear = "Fall 2025",
  fallbackClient?: SupabaseClient | null,
): Promise<{
  universityId: string | null;
  programId: string | null;
  programCode: string;
  subplanId: string | null;
}> {
  const { programCode, subplanId } = parseProgramSelectionKey(rawProgramKey);
  const storedKey = formatProgramSelectionKey(programCode, subplanId);
  const admin = createAdminSupabaseClient();
  const db = admin ?? fallbackClient;

  if (!db) {
    return { universityId: null, programId: null, programCode, subplanId };
  }

  let { data: uni } = await db
    .from("universities")
    .select("id")
    .eq("slug", "umn-tc")
    .maybeSingle();

  if (!uni?.id && admin) {
    const { data: upUni } = await admin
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
      .maybeSingle();
    uni = upUni ?? uni;
  }

  if (!uni?.id) {
    return { universityId: null, programId: null, programCode, subplanId };
  }

  const { data: existingProg } = await db
    .from("degree_programs")
    .select("id")
    .eq("university_id", uni.id)
    .eq("program_code", storedKey)
    .eq("catalog_year", catalogYear)
    .maybeSingle();

  if (existingProg?.id) {
    return {
      universityId: uni.id,
      programId: existingProg.id,
      programCode,
      subplanId,
    };
  }

  if (!admin) {
    return { universityId: uni.id, programId: null, programCode, subplanId };
  }

  const summary = getCseMajorSummary(programCode);
  const eeSpec = programCode === DEFAULT_PROGRAM_CODE ? getDegreeProgramSpec(catalogYear) : null;
  const cseSpec = programCode !== DEFAULT_PROGRAM_CODE ? getCseProgramSpec(programCode) : null;
  const subLabel = subplanId
    ? summary.subplans.find((s) => s.id === subplanId)?.label
    : null;
  const displayName = subLabel ? `${summary.displayName} — ${subLabel}` : summary.displayName;

  const { data: createdProg } = await admin
    .from("degree_programs")
    .upsert(
      {
        university_id: uni.id,
        program_code: storedKey,
        college: "College of Science and Engineering",
        name: displayName,
        degree_type: summary.degreeType,
        catalog_year: catalogYear,
        total_credits_required:
          eeSpec?.thresholds.totalDegreeCredits ?? cseSpec?.thresholds.totalDegreeCredits ?? 120,
        major_credits_required:
          eeSpec?.thresholds.majorCredits ?? cseSpec?.thresholds.majorCredits ?? 80,
        min_umn_credits: 30,
        min_upper_division_major_credits:
          eeSpec?.thresholds.minUpperDivisionMajorCredits ??
          cseSpec?.thresholds.minUpperDivisionMajorCredits ??
          26,
        min_tech_gpa: 2.0,
        min_overall_gpa: 2.0,
        source_url: summary.sourceUrl,
        rules_json: eeSpec ?? { programCode, subplanId, sourceUrl: summary.sourceUrl },
        is_active: true,
      },
      { onConflict: "university_id,program_code,catalog_year" },
    )
    .select("id")
    .maybeSingle();

  return {
    universityId: uni.id,
    programId: createdProg?.id ?? null,
    programCode,
    subplanId,
  };
}
