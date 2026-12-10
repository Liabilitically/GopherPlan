import rawCourses from "@/data/umn-ee-courses.json";
import rawExtraCseCourses from "@/data/umn-cse-courses-extra.json";
import {
  getDegreeProgramSpec,
  type DegreeProgramCatalogSpec,
} from "@/data/umn-ee-catalog-rules";

export interface PrerequisiteClause {
  anyOf: string[];
  allowConcurrent: boolean;
}

export interface GradeStats {
  source: string;
  total_students: number;
  grade_distribution: Record<string, number>;
  most_common_grade: string | null;
  a_rate: number | null;
  pass_rate: number | null;
  avg_gpa: number | null;
  observed_seasons?: string[];
}

export type OfferingConfidence =
  | "verified_catalog"
  | "inferred_gophergrades"
  | "unverified";

export interface CatalogCourse {
  code: string;
  department: string;
  course_number: string;
  title: string;
  description: string;
  credits_min: number;
  credits_max: number;
  prerequisites_raw: string;
  prerequisites_ast: PrerequisiteClause[];
  typical_offerings: string[];
  typical_offerings_label: string;
  offering_confidence: OfferingConfidence;
  is_writing_intensive: boolean;
  lib_ed_tags: string[];
  career_tags: string[];
  source: string;
  coursedog_url: string | null;
  last_verified_at: string;
  grade_stats: GradeStats | null;
}

export function normalizeCourseCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/^1(?=[A-Z]{2,5})/, "");
  const m = cleaned.match(/^([A-Z]{2,5})\s*([0-9][0-9A-Z*]{2,5})$/);
  if (m) {
    return `${m[1]} ${m[2]}`;
  }
  return cleaned.replace(/\s+/g, " ");
}

/**
 * Strips trailing UMN Writing Intensive / Honors suffixes (W, H, V) on 4-digit
 * course numbers so prerequisites like "PHYS 1302" also accept "PHYS 1302W".
 */
export function getCourseBaseCode(raw: string): string {
  const norm = normalizeCourseCode(raw);
  const m = norm.match(/^([A-Z]{2,5}\s+\d{4})[WHV]$/);
  return m ? m[1] : norm;
}

export function expandCourseCodeVariants(codes: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const raw of codes) {
    const norm = normalizeCourseCode(raw);
    out.add(norm);
    out.add(getCourseBaseCode(norm));
  }
  return out;
}

export function doesCourseMatchPrereqCode(
  takenCourseCode: string,
  requiredCourseCode: string,
): boolean {
  const takenNorm = normalizeCourseCode(takenCourseCode);
  const reqNorm = normalizeCourseCode(requiredCourseCode);
  return (
    takenNorm === reqNorm ||
    getCourseBaseCode(takenNorm) === getCourseBaseCode(reqNorm)
  );
}

export function extractCourseLevel(code: string): number {
  const norm = normalizeCourseCode(code);
  const m = norm.match(/\s(\d)\d{3}/);
  return m ? Number(m[1]) * 1000 : 0;
}

const EE_COURSES = rawCourses as CatalogCourse[];
const EXTRA_COURSES = rawExtraCseCourses as CatalogCourse[];
const COURSE_MAP = new Map<string, CatalogCourse>();
for (const c of EE_COURSES) {
  COURSE_MAP.set(normalizeCourseCode(c.code), c);
}
for (const c of EXTRA_COURSES) {
  const norm = normalizeCourseCode(c.code);
  if (!COURSE_MAP.has(norm)) {
    COURSE_MAP.set(norm, c);
  }
}
const COURSE_LIST = Array.from(COURSE_MAP.values());

export function getAllCatalogCourses(): CatalogCourse[] {
  return COURSE_LIST;
}

export function getCatalogCourse(code: string): CatalogCourse | undefined {
  const norm = normalizeCourseCode(code);
  return COURSE_MAP.get(norm) ?? (norm === "EE 4161" ? COURSE_MAP.get("EE 4161W") : undefined);
}

/**
 * Returns whether a course is explicitly verified in the official catalog as
 * offered during Summer vs. unverified/unknown for Summer registration.
 */
export function getSummerOfferingStatus(
  courseCode: string,
): "verified_summer" | "unverified_summer" {
  const cat = getCatalogCourse(courseCode);
  if (
    cat &&
    cat.offering_confidence === "verified_catalog" &&
    cat.typical_offerings.includes("Summer")
  ) {
    return "verified_summer";
  }
  return "unverified_summer";
}

export const LIB_ED_TAG_TO_META: Array<{
  areaId: string;
  match: string;
  id: string;
  label: string;
  pattern: RegExp;
}> = [
  {
    areaId: "le-arts",
    match: "arts/humanities",
    id: "libed-ah",
    label: "Diversified Core: Arts/Humanities",
    pattern: /arts\/humanities|other humanities/i,
  },
  {
    areaId: "le-bio",
    match: "biological sciences",
    id: "libed-bio",
    label: "Diversified Core: Biological Sciences",
    pattern: /biological sciences?/i,
  },
  {
    areaId: "le-phys",
    match: "physical sciences",
    id: "libed-phys",
    label: "Diversified Core: Physical Sciences",
    pattern: /physical sciences?/i,
  },
  {
    areaId: "le-hist",
    match: "historical perspectives",
    id: "libed-hist",
    label: "Diversified Core: Historical Perspectives",
    pattern: /historical perspectives?/i,
  },
  {
    areaId: "le-soc",
    match: "social sciences",
    id: "libed-soc",
    label: "Diversified Core: Social Sciences",
    pattern: /social sciences?/i,
  },
  {
    areaId: "le-lit",
    match: "literature",
    id: "libed-lit",
    label: "Diversified Core: Literature",
    pattern: /\bliterature\b/i,
  },
  {
    areaId: "le-math",
    match: "mathematical thinking",
    id: "libed-math",
    label: "Diversified Core: Mathematical Thinking",
    pattern: /mathematical thinking/i,
  },
  {
    areaId: "le-rpj",
    match: "race, power, and justice",
    id: "libed-rpj",
    label: "Designated Theme: Race, Power, and Justice in the United States",
    pattern:
      /race,?\s*power,?\s*(?:and|&)?\s*justice|diversity and soc(?:ial)? justice|cultural diversity/i,
  },
  {
    areaId: "le-env",
    match: "the environment",
    id: "libed-env",
    label: "Designated Theme: The Environment",
    pattern:
      /(?:^|[:\-–]\s*)(?:liberal education:\s*|designated theme:\s*)?(?:the\s+)?environment(?:\s+theme)?$/i,
  },
  {
    areaId: "le-gp",
    match: "global perspectives",
    id: "libed-gp",
    label: "Designated Theme: Global Perspectives",
    pattern: /global perspectives?|international perspect(?:ive)?s?/i,
  },
  {
    areaId: "le-ts",
    match: "technology and society",
    id: "libed-ts",
    label: "Designated Theme: Technology and Society",
    pattern: /technology\s*(?:and|&)\s*society/i,
  },
  {
    areaId: "le-cle",
    match: "civic life and ethics",
    id: "libed-cle",
    label: "Designated Theme: Civic Life and Ethics",
    pattern:
      /civic\s*life\s*(?:and|&)\s*ethics|citizenship\/publ(?:ic)?\s*ethics|\bc\/pe\b/i,
  },
];

export const LIBED_AREA_BY_TAG_ID: Record<string, string> = Object.fromEntries(
  LIB_ED_TAG_TO_META.map((m) => [m.id, m.areaId]),
);

export const TAG_ID_BY_LIBED_AREA: Record<string, string> = Object.fromEntries(
  LIB_ED_TAG_TO_META.map((m) => [m.areaId, m.id]),
);

const LIB_ED_META_BY_AREA_ID = new Map(LIB_ED_TAG_TO_META.map((m) => [m.areaId, m]));

function getMergedCatalogLibEdTags(courseCode: string): string[] {
  const norm = normalizeCourseCode(courseCode);
  const exact = getCatalogCourse(norm);
  const baseCode = getCourseBaseCode(norm);
  const base = baseCode !== norm ? getCatalogCourse(baseCode) : undefined;
  const rawTags = [...(exact?.lib_ed_tags ?? []), ...(base?.lib_ed_tags ?? [])];
  return rawTags.filter((t): t is string => typeof t === "string" && t.trim().length > 0);
}

/**
 * Checks whether a single catalog tag or APAS requirement label satisfies `areaId`,
 * handling canonical CLE labels, ampersand forms, and historical APAS/GopherGrades names.
 */
export function doesTagMatchLibEdArea(areaId: string, rawLabel: string): boolean {
  const meta = LIB_ED_META_BY_AREA_ID.get(areaId);
  if (!meta) return false;
  return meta.pattern.test(rawLabel.trim());
}

/**
 * Evaluates whether a course satisfies a Liberal Education diversified core or
 * designated theme area via APAS applied requirements, catalog CLE tags (including
 * base-course fallback for W/H/V variants), or verified STEM course equivalents.
 */
export function doesCourseMatchLibEdArea(
  areaId: string,
  course: { course_code: string; title?: string; applied_requirements?: string[] },
  options: { matchHistPrefix?: boolean } = {},
): boolean {
  const norm = normalizeCourseCode(course.course_code);
  const isApCsp =
    norm === "CSCI 1001" || /computer science principles/i.test(course.title ?? "");

  if (areaId === "le-math" && (/^MATH 1[2345]71/.test(norm) || isApCsp)) return true;
  if (
    areaId === "le-phys" &&
    /^(CHEM 1061|CHEM 1071|CHEM 1071H|PHYS 1301|PHYS 1401)/.test(norm)
  ) {
    return true;
  }
  if (areaId === "le-hist" && options.matchHistPrefix && /^HIST /.test(norm)) return true;
  if (areaId === "le-soc" && /^(ECON 1101|ECON 1102|PSY 1001)/.test(norm)) return true;
  if (areaId === "le-gp" && /^ECON 1101/.test(norm)) return true;
  if (areaId === "le-ts" && isApCsp) return true;

  for (const tag of getMergedCatalogLibEdTags(norm)) {
    if (doesTagMatchLibEdArea(areaId, tag)) return true;
  }
  for (const req of course.applied_requirements ?? []) {
    if (typeof req === "string" && doesTagMatchLibEdArea(areaId, req)) return true;
  }
  return false;
}

export function getApprovedRequirementTagsForCourse(
  code: string,
  spec: DegreeProgramCatalogSpec = getDegreeProgramSpec(),
): Array<{ id: string; label: string; sourceUrl: string }> {
  const rawNorm = normalizeCourseCode(code);
  const norm = rawNorm === "EE 4161" ? "EE 4161W" : rawNorm;
  const catalogCourse = getCatalogCourse(norm);
  const tags: Array<{ id: string; label: string; sourceUrl: string }> = [];
  const seenIds = new Set<string>();
  const pushTag = (tag: { id: string; label: string; sourceUrl: string }) => {
    if (seenIds.has(tag.id)) return;
    seenIds.add(tag.id);
    tags.push(tag);
  };

  if (spec.firstYearExperience.courses.includes(norm)) {
    pushTag({
      id: spec.firstYearExperience.id,
      label: "First-Year Experience",
      sourceUrl: spec.firstYearExperience.sourceUrl,
    });
  }
  for (const grp of spec.admissionRequirements) {
    if (grp.paths.some((p) => p.includes(norm))) {
      pushTag({ id: grp.id, label: `Admission: ${grp.label}`, sourceUrl: spec.sourceUrl });
    }
  }
  for (const grp of spec.foundationalMathScience) {
    if (grp.paths.some((p) => p.includes(norm))) {
      pushTag({ id: grp.id, label: grp.label, sourceUrl: spec.sourceUrl });
    }
  }
  for (const slot of spec.requiredEeCourses.requiredSlots) {
    if (slot.acceptedCodes.includes(norm)) {
      pushTag({
        id: slot.id,
        label: `Required EE: ${slot.name}`,
        sourceUrl: spec.requiredEeCourses.sourceUrl,
      });
    }
  }
  if (norm === spec.technicalElectives.seniorDesignCourse) {
    pushTag({
      id: "senior-design",
      label: "Senior Design Project",
      sourceUrl: spec.technicalElectives.sourceUrl,
    });
  }
  if (spec.technicalElectives.labRequirement.approvedLabCourses.includes(norm)) {
    pushTag({
      id: spec.technicalElectives.labRequirement.id,
      label: "EE Lab Requirement",
      sourceUrl: spec.technicalElectives.labRequirement.sourceUrl,
    });
  }
  for (const area of spec.technicalElectives.breadthAndDepth.specialtyAreas) {
    if (area.courses.includes(norm)) {
      pushTag({
        id: area.id,
        label: `Specialty: ${area.name}`,
        sourceUrl: spec.technicalElectives.breadthAndDepth.sourceUrl,
      });
    }
  }
  const isCorePrefix = spec.technicalElectives.coreEePrefixes.some((p) => norm.startsWith(p));
  const isCross = spec.technicalElectives.coreEeCrossListedAllowed.includes(norm);
  const isExcluded = spec.technicalElectives.coreEeExcluded.includes(norm);
  if (isCorePrefix || isCross ? !isExcluded : false) {
    pushTag({
      id: "core-ee-electives",
      label: "Core 4xxx/5xxx EE Technical Elective",
      sourceUrl: spec.technicalElectives.sourceUrl,
    });
  }
  const addl = spec.technicalElectives.additionalElectives;
  if (
    addl.approvedCourses.includes(norm) ||
    addl.busLawEntCourses.includes(norm) ||
    addl.coopPair.includes(norm) ||
    addl.honorsPair.includes(norm) ||
    (addl.approvedWildcardPrefixes.some((p) => norm.startsWith(p)) &&
      !addl.excludedCourses.includes(norm))
  ) {
    pushTag({
      id: addl.id,
      label: "Additional Approved Technical Elective",
      sourceUrl: addl.sourceUrl,
    });
  }
  if (spec.writingIntensive.firstYearWritingCourses.includes(norm)) {
    pushTag({
      id: "first-year-writing",
      label: "First-Year Writing",
      sourceUrl: spec.writingIntensive.sourceUrl,
    });
  }
  if (spec.writingIntensive.upperDivMajorWiOptions.includes(norm)) {
    pushTag({
      id: "upper-div-major-wi",
      label: "Upper-Division Writing Intensive in Major",
      sourceUrl: spec.writingIntensive.sourceUrl,
    });
  }
  if (catalogCourse?.is_writing_intensive || /\dW$/.test(norm) || /\dV$/.test(norm)) {
    pushTag({
      id: "writing-intensive",
      label: "Writing Intensive",
      sourceUrl: spec.writingIntensive.sourceUrl,
    });
  }

  for (const rawTag of getMergedCatalogLibEdTags(norm)) {
    for (const meta of LIB_ED_TAG_TO_META) {
      if (meta.pattern.test(rawTag.trim())) {
        pushTag({
          id: meta.id,
          label: meta.label,
          sourceUrl: spec.liberalEducation.sourceUrl,
        });
      }
    }
  }
  if (/^(MATH 1[235]71|CSCI 1001)/.test(norm)) {
    pushTag({
      id: "libed-math",
      label: "Diversified Core: Mathematical Thinking",
      sourceUrl: spec.liberalEducation.sourceUrl,
    });
  }
  if (norm === "CSCI 1001") {
    pushTag({
      id: "libed-ts",
      label: "Designated Theme: Technology and Society",
      sourceUrl: spec.liberalEducation.sourceUrl,
    });
  }
  if (/^(CHEM 1061|CHEM 1071|CHEM 1071H|PHYS 1301W|PHYS 1401V)/.test(norm)) {
    pushTag({
      id: "libed-phys",
      label: "Diversified Core: Physical Sciences",
      sourceUrl: spec.liberalEducation.sourceUrl,
    });
  }

  return tags;
}

export function arePrerequisitesMet(
  courseCode: string,
  completedSet: Set<string>,
  currentTermSet: Set<string> = new Set(),
): { met: boolean; missingStrict: string[][]; missingConcurrent: string[][] } {
  const course = getCatalogCourse(courseCode);
  if (!course || course.prerequisites_ast.length === 0) {
    return { met: true, missingStrict: [], missingConcurrent: [] };
  }

  const expandedPrior = expandCourseCodeVariants(completedSet);
  const expandedCurrent = expandCourseCodeVariants(currentTermSet);

  const missingStrict: string[][] = [];
  const missingConcurrent: string[][] = [];

  for (const clause of course.prerequisites_ast) {
    const anyPrior = clause.anyOf.some((c) => {
      const norm = normalizeCourseCode(c);
      return expandedPrior.has(norm) || expandedPrior.has(getCourseBaseCode(norm));
    });
    if (anyPrior) continue;

    if (clause.allowConcurrent) {
      const anyCurrent = clause.anyOf.some((c) => {
        const norm = normalizeCourseCode(c);
        return expandedCurrent.has(norm) || expandedCurrent.has(getCourseBaseCode(norm));
      });
      if (!anyCurrent) {
        missingConcurrent.push(clause.anyOf);
      }
    } else {
      missingStrict.push(clause.anyOf);
    }
  }

  return {
    met: missingStrict.length === 0 && missingConcurrent.length === 0,
    missingStrict,
    missingConcurrent,
  };
}
