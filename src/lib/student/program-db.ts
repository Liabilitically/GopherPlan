import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  DEFAULT_PROGRAM_CODE,
  formatDualProgramSelectionKey,
  getCseMajorSummary,
  parseDualProgramSelectionKey,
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
  secondaryProgramCode: string | null;
  secondarySubplanId: string | null;
}> {
  const {
    programCode,
    subplanId,
    secondaryProgramCode,
    secondarySubplanId,
  } = parseDualProgramSelectionKey(rawProgramKey);
  const storedKey = formatDualProgramSelectionKey(
    programCode,
    subplanId,
    secondaryProgramCode,
    secondarySubplanId,
  );
  const admin = createAdminSupabaseClient();
  const db = admin ?? fallbackClient;

  if (!db) {
    return {
      universityId: null,
      programId: null,
      programCode,
      subplanId,
      secondaryProgramCode,
      secondarySubplanId,
    };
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
    return {
      universityId: null,
      programId: null,
      programCode,
      subplanId,
      secondaryProgramCode,
      secondarySubplanId,
    };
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
      secondaryProgramCode,
      secondarySubplanId,
    };
  }

  if (!admin) {
    return {
      universityId: uni.id,
      programId: null,
      programCode,
      subplanId,
      secondaryProgramCode,
      secondarySubplanId,
    };
  }

  const summary = getCseMajorSummary(programCode);
  const eeSpec = programCode === DEFAULT_PROGRAM_CODE ? getDegreeProgramSpec(catalogYear) : null;
  const cseSpec = programCode !== DEFAULT_PROGRAM_CODE ? getCseProgramSpec(programCode) : null;
  const subLabel = subplanId
    ? summary.subplans.find((s) => s.id === subplanId)?.label
    : null;
  const primaryDisplayName = subLabel ? `${summary.displayName} — ${subLabel}` : summary.displayName;

  const secSummary = secondaryProgramCode ? getCseMajorSummary(secondaryProgramCode) : null;
  const secEeSpec =
    secondaryProgramCode === DEFAULT_PROGRAM_CODE ? getDegreeProgramSpec(catalogYear) : null;
  const secCseSpec =
    secondaryProgramCode && secondaryProgramCode !== DEFAULT_PROGRAM_CODE
      ? getCseProgramSpec(secondaryProgramCode)
      : null;
  const secSubLabel =
    secSummary && secondarySubplanId
      ? secSummary.subplans.find((s) => s.id === secondarySubplanId)?.label
      : null;
  const secDisplayName = secSummary
    ? secSubLabel
      ? `${secSummary.displayName} — ${secSubLabel}`
      : secSummary.displayName
    : null;

  const displayName = secDisplayName
    ? `${primaryDisplayName} + ${secDisplayName}`
    : primaryDisplayName;

  const primaryTotal =
    eeSpec?.thresholds.totalDegreeCredits ?? cseSpec?.thresholds.totalDegreeCredits ?? 120;
  const secTotal =
    secEeSpec?.thresholds.totalDegreeCredits ?? secCseSpec?.thresholds.totalDegreeCredits ?? 0;
  const primaryMajorCr = eeSpec?.thresholds.majorCredits ?? cseSpec?.thresholds.majorCredits ?? 80;
  const secMajorCr =
    secEeSpec?.thresholds.majorCredits ?? secCseSpec?.thresholds.majorCredits ?? 0;

  const { data: createdProg } = await admin
    .from("degree_programs")
    .upsert(
      {
        university_id: uni.id,
        program_code: storedKey,
        college: "College of Science and Engineering",
        name: displayName,
        degree_type: secSummary
          ? `${summary.degreeType} + ${secSummary.degreeType}`
          : summary.degreeType,
        catalog_year: catalogYear,
        total_credits_required: Math.max(primaryTotal, secTotal),
        major_credits_required: Math.max(primaryMajorCr, secMajorCr),
        min_umn_credits: 30,
        min_upper_division_major_credits:
          eeSpec?.thresholds.minUpperDivisionMajorCredits ??
          cseSpec?.thresholds.minUpperDivisionMajorCredits ??
          26,
        min_tech_gpa: 2.0,
        min_overall_gpa: 2.0,
        source_url: summary.sourceUrl,
        rules_json: secSummary
          ? {
              dualMajor: true,
              programCode,
              subplanId,
              secondaryProgramCode,
              secondarySubplanId,
              sourceUrl: summary.sourceUrl,
              secondarySourceUrl: secSummary.sourceUrl,
            }
          : eeSpec ?? { programCode, subplanId, sourceUrl: summary.sourceUrl },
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
    secondaryProgramCode,
    secondarySubplanId,
  };
}
