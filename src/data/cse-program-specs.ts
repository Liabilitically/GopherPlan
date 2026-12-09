import rawCsePrograms from "@/data/umn-cse-programs.json";
import { parseProgramSelectionKey, DEFAULT_PROGRAM_CODE } from "@/data/cse-majors";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";
import { getApprovedRequirementTagsForCourse, normalizeCourseCode } from "@/lib/catalog";

export interface CseRuleClause {
  anyOf: string[];
}

export interface CseRequirementRule {
  id: string;
  name: string;
  kind: "exact_all" | "choose_one" | "pool" | "group" | "wildcard_pool" | "note";
  logic: "allOf" | "anyOf";
  minCredits: number | null;
  maxCredits: number | null;
  minCourses: number | null;
  maxCourses: number | null;
  clauses: CseRuleClause[];
  wildcardPrefixes: string[];
  notes?: string;
  subRules: CseRequirementRule[];
}

export interface CseRequirementGroup {
  id: string;
  name: string;
  category: "admission" | "major_core" | "tech_electives" | "upper_div_wi";
  isSubplan: boolean;
  subplanId: string | null;
  rules: CseRequirementRule[];
}

export interface CseProgramSpec {
  programCode: string;
  name: string;
  degreeType: string;
  displayName: string;
  catalogDisplayName: string;
  college: string;
  departmentName: string;
  sourceUrl: string;
  samplePlanUrl: string | null;
  subplans: Array<{ id: string; label: string }>;
  defaultSubplanId: string | null;
  thresholds: {
    totalDegreeCredits: number;
    majorCredits: number;
    minUmnCredits: number;
    minFinalUmnCredits: number;
    minUpperDivisionMajorCredits: number;
    maxSGradeCredits: number;
    minOverallGpa: number;
    minTechnicalGpa: number;
    transferExemptFirstYearExperience: boolean;
  };
  requirementGroups: CseRequirementGroup[];
}

const CSE_PROGRAMS = rawCsePrograms as CseProgramSpec[];
const CSE_PROGRAM_MAP = new Map<string, CseProgramSpec>(
  CSE_PROGRAMS.map((p) => [p.programCode, p]),
);

export function getCseProgramSpec(programCodeOrKey: string): CseProgramSpec | undefined {
  const { programCode } = parseProgramSelectionKey(programCodeOrKey);
  return CSE_PROGRAM_MAP.get(programCode);
}

export function getAllCseProgramSpecs(): CseProgramSpec[] {
  return CSE_PROGRAMS;
}

export function ruleMatchesCourse(rule: CseRequirementRule, normalizedCode: string): boolean {
  if (rule.clauses.some((cl) => cl.anyOf.some((c) => normalizeCourseCode(c) === normalizedCode))) {
    return true;
  }
  if (rule.wildcardPrefixes.some((p) => normalizedCode.startsWith(p))) {
    return true;
  }
  return rule.subRules.some((sr) => ruleMatchesCourse(sr, normalizedCode));
}

export function getActiveGroupsForSubplan(
  spec: CseProgramSpec,
  subplanId?: string | null,
): CseRequirementGroup[] {
  const targetSubplan =
    subplanId && spec.subplans.some((s) => s.id === subplanId)
      ? subplanId
      : spec.defaultSubplanId;
  return spec.requirementGroups.filter(
    (g) => !g.isSubplan || g.subplanId === targetSubplan,
  );
}

export function getApprovedRequirementTagsForProgram(
  code: string,
  programCodeOrKey?: string | null,
  catalogYear?: string,
  subplanId?: string | null,
): Array<{ id: string; label: string; sourceUrl: string }> {
  const parsed = parseProgramSelectionKey(programCodeOrKey);
  const resolvedCode = parsed.programCode;
  const resolvedSubplan = subplanId ?? parsed.subplanId;

  if (resolvedCode === DEFAULT_PROGRAM_CODE) {
    return getApprovedRequirementTagsForCourse(code, getDegreeProgramSpec(catalogYear));
  }

  const prog = getCseProgramSpec(resolvedCode);
  if (!prog) {
    return getApprovedRequirementTagsForCourse(code, getDegreeProgramSpec(catalogYear));
  }

  const norm = normalizeCourseCode(code);
  // Start with universal university tags (LibEd, WI, FYE) from catalog helper
  const baseTags = getApprovedRequirementTagsForCourse(norm, getDegreeProgramSpec(catalogYear)).filter(
    (t) =>
      t.id === "fye-node" ||
      t.id === "first-year-writing" ||
      t.id === "writing-intensive" ||
      t.id.startsWith("libed-"),
  );

  const tags = [...baseTags];
  const seen = new Set(tags.map((t) => t.id));
  const groups = getActiveGroupsForSubplan(prog, resolvedSubplan);

  for (const grp of groups) {
    if (grp.rules.some((r) => ruleMatchesCourse(r, norm))) {
      const id =
        grp.category === "upper_div_wi" ? "upper-div-major-wi" : grp.id;
      if (!seen.has(id)) {
        seen.add(id);
        tags.unshift({
          id,
          label: `${prog.name}: ${grp.name}`,
          sourceUrl: prog.sourceUrl,
        });
      }
    }
  }

  return tags;
}

export function getCombinedRequirementTagsForPrograms(
  code: string,
  programs: Array<{ programCode: string; subplanId?: string | null }>,
  catalogYear?: string,
): Array<{ id: string; label: string; sourceUrl: string }> {
  if (programs.length === 0) {
    return getApprovedRequirementTagsForCourse(code, getDegreeProgramSpec(catalogYear));
  }
  if (programs.length === 1) {
    return getApprovedRequirementTagsForProgram(
      code,
      programs[0].programCode,
      catalogYear,
      programs[0].subplanId,
    );
  }
  const combined: Array<{ id: string; label: string; sourceUrl: string }> = [];
  const seen = new Set<string>();
  const sharedIds = new Set(["fye-node", "first-year-writing", "writing-intensive"]);
  for (let idx = 0; idx < programs.length; idx++) {
    const p = programs[idx];
    const tags = getApprovedRequirementTagsForProgram(
      code,
      p.programCode,
      catalogYear,
      p.subplanId,
    );
    for (const tag of tags) {
      const isShared = sharedIds.has(tag.id) || tag.id.startsWith("libed-");
      const key = isShared ? tag.id : `${p.programCode}:${tag.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(tag);
    }
  }
  return combined;
}

export function isCoursePartOfProgramMajor(
  code: string,
  spec: CseProgramSpec,
  subplanId?: string | null,
): boolean {
  const norm = normalizeCourseCode(code);
  const groups = getActiveGroupsForSubplan(spec, subplanId);
  if (groups.some((g) => g.rules.some((r) => ruleMatchesCourse(r, norm)))) {
    return true;
  }
  // Major department prefix courses at 2xxx-5xxx also belong to major credits
  const deptMatch = norm.match(/^([A-Z]{2,5})\s+(\d)\d{3}/);
  if (!deptMatch) return false;
  const [, dept, lvl] = deptMatch;
  if (Number(lvl) >= 2 && spec.departmentName && dept === spec.departmentName) {
    return true;
  }
  return false;
}
