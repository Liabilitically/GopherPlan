import {
  arePrerequisitesMet,
  expandCourseCodeVariants,
  extractCourseLevel,
  getAllCatalogCourses,
  getCatalogCourse,
  getCourseBaseCode,
  normalizeCourseCode,
  type CatalogCourse,
} from "@/lib/catalog";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";
import { DEFAULT_PROGRAM_CODE, parseProgramSelectionKey } from "@/data/cse-majors";
import {
  getActiveGroupsForSubplan,
  getApprovedRequirementTagsForProgram,
  getCseProgramSpec,
  ruleMatchesCourse,
  type CseProgramSpec,
  type CseRequirementGroup,
  type CseRequirementRule,
} from "@/data/cse-program-specs";
import {
  evaluateCseProgramProgress,
  getRuleSpecificityPriority,
} from "@/lib/degree-engine/cse-evaluator";
import type { DegreeEvaluationResult, StudentCourseInput } from "@/lib/degree-engine/evaluator";
import {
  generateSemesterSequence,
  type GeneratedGraduationPlan,
  type PlannedCourseItem,
  type PlannedSemester,
  type PlannerPreferences,
} from "@/lib/planner/solver";
import { parseTermOrdinal } from "@/lib/planner/terms";

export function isSummerOnlyCourse(cat: CatalogCourse | undefined): boolean {
  if (!cat || cat.offering_confidence === "unverified" || cat.typical_offerings.length === 0) {
    return false;
  }
  return (
    cat.typical_offerings.includes("Summer") &&
    !cat.typical_offerings.includes("Fall") &&
    !cat.typical_offerings.includes("Spring")
  );
}

export function isOfferedInSeason(
  course: CatalogCourse | undefined,
  season: "Fall" | "Spring" | "Summer",
): boolean {
  if (!course || course.offering_confidence === "unverified" || course.typical_offerings.length === 0) {
    return true;
  }
  return course.typical_offerings.includes(season);
}

export function getCourseCredits(code: string): number {
  const cat = getCatalogCourse(code);
  return cat && cat.credits_min > 0 ? cat.credits_min : 3;
}

const STUDY_ABROAD_PREFIX_RE =
  /^(MADR|FLOR|TOLE|MONT|SIDN|SENE|DUBN|ROME|LOND|PARI|GLAS|COPEN|VIEN|SANT|AMST|BERL|PRAG|SEOU|SHAN|SYDN|TOKY)\b/;

export function isResearchOrHonorsSpecial(cat: CatalogCourse | undefined, code: string): boolean {
  if (/H$|V$/.test(code)) return true;
  if (!cat) return false;
  return /\b(directed study|directed research|honors thesis|honors seminar|cooperative industrial|industrial assignment|co-?op|internship|readings|special topics)\b/i.test(
    cat.title,
  );
}

export function pickBestClauseOption(
  anyOf: string[],
  alreadyTakenOrPlanned: Set<string>,
  excludedSet: Set<string>,
  prefs: PlannerPreferences,
  useVariantMatch = false,
): string | null {
  const expandedTaken = useVariantMatch
    ? expandCourseCodeVariants(alreadyTakenOrPlanned)
    : alreadyTakenOrPlanned;
  for (const raw of anyOf) {
    const c = normalizeCourseCode(raw);
    if (
      expandedTaken.has(c) ||
      (useVariantMatch && expandedTaken.has(getCourseBaseCode(c)))
    ) {
      return null; // Already satisfied
    }
  }
  const candidates = anyOf
    .map(normalizeCourseCode)
    .filter((c) => !excludedSet.has(c));
  if (candidates.length === 0) return null;

  const scored = candidates.map((code, idx) => {
    const cat = getCatalogCourse(code);
    let score = -idx * 4; // Preserve primary UMN catalog ordering unless overridden
    if (!cat) score -= 500;
    if (STUDY_ABROAD_PREFIX_RE.test(code)) score -= 250;
    if (isResearchOrHonorsSpecial(cat, code)) score -= 120;
    if ((cat?.prerequisites_ast.length ?? 0) > 0) {
      const priorCheck = arePrerequisitesMet(code, alreadyTakenOrPlanned, alreadyTakenOrPlanned);
      if (priorCheck.met) score += 12;
    }
    if (cat?.typical_offerings.includes("Fall") && cat?.typical_offerings.includes("Spring")) {
      score += 4;
    }
    if (cat?.grade_stats?.avg_gpa != null) score += cat.grade_stats.avg_gpa * 2;
    const hay = `${code} ${cat?.title ?? ""} ${cat?.description ?? ""}`.toLowerCase();
    for (const fav of prefs.favoriteSubjects) {
      if (fav.trim() && hay.includes(fav.trim().toLowerCase())) score += 15;
    }
    for (const dis of prefs.dislikedSubjects) {
      if (dis.trim() && hay.includes(dis.trim().toLowerCase())) score -= 80;
    }
    return { code, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.code ?? null;
}

export function collectCseFeasibilityNotes(
  postEval: DegreeEvaluationResult,
  spec: CseProgramSpec,
  initialNotes: string[],
): string[] {
  const notes = [...initialNotes];
  const out = postEval.outstandingSummary;

  if (out.missingRequiredCourses.length > 0) {
    notes.push(`Missing required courses: ${out.missingRequiredCourses.join(", ")}.`);
  }
  if (out.missingFirstYearWriting) {
    notes.push("Missing First-Year Writing requirement (WRIT 1301 or WRIT 1401).");
  }
  if (out.missingUpperDivMajorWi) {
    notes.push(`Missing Upper-Division Writing Intensive course within ${spec.name}.`);
  }
  if (out.missingLibEdAreas.length > 0) {
    notes.push(
      `Outstanding Liberal Education area(s): ${out.missingLibEdAreas.map((a) => a.name).join(", ")}.`,
    );
  }
  if (out.remainingTechElectiveCreditsNeeded > 0) {
    notes.push(
      `Still needs ${out.remainingTechElectiveCreditsNeeded} more Technical Elective credits.`,
    );
  }
  if (out.remainingMajorCreditsNeeded > 0) {
    notes.push(
      `Still needs ${out.remainingMajorCreditsNeeded} major credits to reach ${spec.thresholds.majorCredits}.`,
    );
  }
  if (out.remainingTotalDegreeCreditsNeeded > 0) {
    notes.push(
      `Still needs ${out.remainingTotalDegreeCreditsNeeded} total degree credits to reach ${spec.thresholds.totalDegreeCredits}.`,
    );
  }
  return Array.from(new Set(notes));
}

export function generateCseProgramPlan(
  existingCourses: StudentCourseInput[],
  prefs: PlannerPreferences,
): GeneratedGraduationPlan {
  const { programCode, subplanId: parsedSubplan } = parseProgramSelectionKey(
    prefs.programCode ?? DEFAULT_PROGRAM_CODE,
  );
  const spec: CseProgramSpec =
    getCseProgramSpec(programCode) ?? getCseProgramSpec("019627107")!;
  const resolvedSubplan = prefs.subplanId ?? parsedSubplan ?? spec.defaultSubplanId;
  const genEdSpec = getDegreeProgramSpec(prefs.catalogYear);

  const preEval = evaluateCseProgramProgress(existingCourses, spec.programCode, prefs.catalogYear, {
    studentIsTransfer: prefs.studentIsTransfer,
    subplanId: resolvedSubplan,
  });

  const excludedSet = new Set(prefs.excludedCourses.map(normalizeCourseCode));
  const lockedMap = new Map<string, string>();
  for (const [k, v] of Object.entries(prefs.lockedAssignments)) {
    const norm = normalizeCourseCode(k);
    if (!excludedSet.has(norm)) lockedMap.set(norm, v);
  }

  const termDefs = generateSemesterSequence(
    prefs.startAfterTerm ?? null,
    prefs.targetGradTerm,
    prefs.referenceDate ?? new Date(),
  );
  const termNameSet = new Set(termDefs.map((t) => t.term));

  const alreadyEnrolledInPlan = new Map<string, { term: string; credits: number; status: string }>();
  const completedOrPriorCodes = new Set<string>();

  for (const c of existingCourses) {
    if (c.status === "needs_review") continue;
    const norm = normalizeCourseCode(c.course_code);
    const parsedTerm = c.term ? parseTermOrdinal(c.term) : null;
    const canonicalTerm = parsedTerm ? `${parsedTerm.season} ${parsedTerm.year}` : null;
    if (c.status !== "completed" && canonicalTerm && termNameSet.has(canonicalTerm)) {
      alreadyEnrolledInPlan.set(norm, {
        term: canonicalTerm,
        credits: Number(c.credits) || getCourseCredits(norm),
        status: c.status,
      });
    } else {
      completedOrPriorCodes.add(norm);
    }
  }

  const scheduledSet = new Set<string>([
    ...completedOrPriorCodes,
    ...alreadyEnrolledInPlan.keys(),
  ]);

  interface Bucket {
    term: string;
    season: "Fall" | "Spring" | "Summer";
    year: number;
    codes: string[];
    credits: number;
    reasons: Record<
      string,
      {
        why: string;
        reqs: string[];
        locked: boolean;
        isPlaceholder?: boolean;
        alreadyEnrolled?: boolean;
      }
    >;
  }

  const buckets: Bucket[] = termDefs.map((t) => ({
    term: t.term,
    season: t.season,
    year: t.year,
    codes: [],
    credits: 0,
    reasons: {},
  }));
  const bucketIndexByTerm = new Map(buckets.map((b, i) => [b.term, i]));
  const feasibilityNotes: string[] = [];

  for (const [code, info] of alreadyEnrolledInPlan.entries()) {
    const idx = bucketIndexByTerm.get(info.term);
    if (idx === undefined) continue;
    const tags = getApprovedRequirementTagsForProgram(
      code,
      spec.programCode,
      prefs.catalogYear,
      resolvedSubplan,
    ).map((t) => t.label);
    buckets[idx].codes.push(code);
    buckets[idx].credits += info.credits;
    buckets[idx].reasons[code] = {
      why:
        info.status === "in_progress"
          ? "Registered / in progress for this upcoming semester from your APAS report."
          : "Included from your planned course list.",
      reqs: tags.length > 0 ? tags : ["Program Coursework"],
      locked: true,
      isPlaceholder: false,
      alreadyEnrolled: true,
    };
  }

  // Place explicitly locked non-enrolled courses
  for (const [code, term] of lockedMap.entries()) {
    if (scheduledSet.has(code)) continue;
    const idx = bucketIndexByTerm.get(term);
    if (idx === undefined) continue;
    const cr = getCourseCredits(code);
    const cat = getCatalogCourse(code);
    if (!isOfferedInSeason(cat, buckets[idx].season)) {
      feasibilityNotes.push(
        `Locked placement warning: ${code} is typically offered in ${cat?.typical_offerings_label || "other terms"}, not ${buckets[idx].season}.`,
      );
    }
    const tags = getApprovedRequirementTagsForProgram(
      code,
      spec.programCode,
      prefs.catalogYear,
      resolvedSubplan,
    ).map((t) => t.label);
    buckets[idx].codes.push(code);
    buckets[idx].credits += cr;
    buckets[idx].reasons[code] = {
      why: `Locked by you into ${term}.`,
      reqs: tags.length > 0 ? tags : ["User Locked Selection"],
      locked: true,
    };
    scheduledSet.add(code);
  }

  const getCompletedBefore = (bucketIdx: number): Set<string> => {
    const s = new Set(completedOrPriorCodes);
    for (let i = 0; i < bucketIdx; i++) {
      for (const c of buckets[i].codes) s.add(c);
    }
    return s;
  };

  const itemMetaByCode = new Map<string, { why: string; reqs: string[] }>();

  const tryPlaceInBucket = (
    bucketIdx: number,
    norm: string,
    why: string,
    reqs: string[],
    isPlaceholder: boolean,
  ): boolean => {
    const b = buckets[bucketIdx];
    const cr = isPlaceholder ? 3 : getCourseCredits(norm);
    if (b.credits + cr > prefs.maxCreditsPerSemester) return false;
    const cat = isPlaceholder ? undefined : getCatalogCourse(norm);
    if (!isPlaceholder && !isOfferedInSeason(cat, b.season)) return false;

    if (isPlaceholder) {
      b.codes.push(norm);
      b.credits = Number((b.credits + cr).toFixed(2));
      b.reasons[norm] = { why, reqs, locked: false, isPlaceholder };
      return true;
    }

    const prior = getCompletedBefore(bucketIdx);
    const current = new Set(b.codes);
    const prereq = arePrerequisitesMet(norm, prior, current);
    if (prereq.met) {
      b.codes.push(norm);
      b.credits = Number((b.credits + cr).toFixed(2));
      b.reasons[norm] = { why, reqs, locked: false, isPlaceholder: false };
      scheduledSet.add(norm);
      return true;
    }

    // Attempt atomic co-placement for mutual concurrent corequisites (e.g. CHEM 1071 + CHEM 1065)
    if (prereq.missingStrict.length > 0 || prereq.missingConcurrent.length === 0) {
      return false;
    }

    const partners: Array<{ code: string; cr: number; why: string; reqs: string[] }> = [];
    const augmentedCurrent = new Set(current);
    augmentedCurrent.add(norm);
    let totalAddedCredits = cr;

    const concurrentClauses = (cat?.prerequisites_ast ?? []).filter(
      (clause) =>
        clause.allowConcurrent &&
        !clause.anyOf.some((c) => {
          const nc = normalizeCourseCode(c);
          return prior.has(nc) || augmentedCurrent.has(nc);
        }),
    );

    for (const clause of concurrentClauses) {
      if (clause.anyOf.some((c) => augmentedCurrent.has(normalizeCourseCode(c)) || prior.has(normalizeCourseCode(c)))) {
        continue;
      }
      const partnerCode = pickBestClauseOption(
        clause.anyOf,
        scheduledSet,
        excludedSet,
        prefs,
      );
      if (!partnerCode || scheduledSet.has(partnerCode) || augmentedCurrent.has(partnerCode)) {
        return false;
      }
      const partnerCat = getCatalogCourse(partnerCode);
      const partnerCr = getCourseCredits(partnerCode);
      if (
        !isOfferedInSeason(partnerCat, b.season) ||
        b.credits + totalAddedCredits + partnerCr > prefs.maxCreditsPerSemester
      ) {
        return false;
      }
      const partnerMeta = itemMetaByCode.get(partnerCode);
      partners.push({
        code: partnerCode,
        cr: partnerCr,
        why: partnerMeta?.why ?? `Co-requisite paired with ${norm}.`,
        reqs: partnerMeta?.reqs ?? reqs,
      });
      augmentedCurrent.add(partnerCode);
      totalAddedCredits += partnerCr;
    }

    if (partners.length === 0) return false;
    if (!arePrerequisitesMet(norm, prior, augmentedCurrent).met) return false;
    for (const p of partners) {
      if (!arePrerequisitesMet(p.code, prior, augmentedCurrent).met) return false;
    }

    b.codes.push(norm);
    b.reasons[norm] = { why, reqs, locked: false, isPlaceholder: false };
    scheduledSet.add(norm);
    for (const p of partners) {
      b.codes.push(p.code);
      b.reasons[p.code] = { why: p.why, reqs: p.reqs, locked: false, isPlaceholder: false };
      scheduledSet.add(p.code);
    }
    b.credits = Number((b.credits + totalAddedCredits).toFixed(2));
    return true;
  };

  const placeCourse = (
    code: string,
    why: string,
    reqs: string[],
    minBucketIdx = 0,
    isPlaceholder = false,
  ): boolean => {
    const norm = isPlaceholder ? code : normalizeCourseCode(code);
    if (!isPlaceholder && (scheduledSet.has(norm) || excludedSet.has(norm))) {
      return !excludedSet.has(norm);
    }
    const allowSummer = !isPlaceholder && isSummerOnlyCourse(getCatalogCourse(norm));
    for (let i = minBucketIdx; i < buckets.length; i++) {
      if (buckets[i].season === "Summer" && !allowSummer) continue;
      if (tryPlaceInBucket(i, norm, why, reqs, isPlaceholder)) return true;
    }
    return false;
  };

  const placePoolLeastLoaded = (
    code: string,
    why: string,
    reqs: string[],
    minBucketIdx = 0,
    isPlaceholder = false,
  ): boolean => {
    const norm = isPlaceholder ? code : normalizeCourseCode(code);
    if (!isPlaceholder && (scheduledSet.has(norm) || excludedSet.has(norm))) {
      return !excludedSet.has(norm);
    }
    const eligible = buckets
      .map((b, idx) => ({ b, idx }))
      .filter(({ b, idx }) => idx >= minBucketIdx && b.season !== "Summer")
      .sort((x, y) => x.b.credits - y.b.credits || x.idx - y.idx);

    for (const { idx } of eligible) {
      if (tryPlaceInBucket(idx, norm, why, reqs, isPlaceholder)) return true;
    }
    return false;
  };

  // Helper: gather candidate courses from a pool rule
  const getPoolCandidates = (rule: CseRequirementRule): CatalogCourse[] => {
    const candidateMap = new Map<string, CatalogCourse>();
    const addCode = (c: string) => {
      const norm = normalizeCourseCode(c);
      if (scheduledSet.has(norm) || excludedSet.has(norm)) return;
      const cat = getCatalogCourse(norm);
      if (cat && !candidateMap.has(norm)) candidateMap.set(norm, cat);
    };
    const walk = (r: CseRequirementRule) => {
      for (const cl of r.clauses) for (const c of cl.anyOf) addCode(c);
      if (r.wildcardPrefixes.length > 0) {
        for (const cat of getAllCatalogCourses()) {
          if (r.wildcardPrefixes.some((p) => cat.code.startsWith(p))) {
            addCode(cat.code);
          }
        }
      }
      for (const sr of r.subRules) walk(sr);
    };
    walk(rule);
    return Array.from(candidateMap.values());
  };

  // Step 1: Collect missing core courses & FYE / FYW before Upper-Div Electives
  const coreQueue: Array<{ code: string; why: string; reqs: string[]; priority: number }> = [];
  const queuedCodes = new Set<string>(scheduledSet);

  const enqueueWithPrereqs = (
    rawCode: string,
    why: string,
    reqs: string[],
    priority: number,
    depth = 0,
  ) => {
    const code = normalizeCourseCode(rawCode);
    if (queuedCodes.has(code) || excludedSet.has(code)) return;
    if (depth < 3) {
      const cat = getCatalogCourse(code);
      const expandedQueued = expandCourseCodeVariants(queuedCodes);
      for (const clause of cat?.prerequisites_ast ?? []) {
        const alreadySat = clause.anyOf.some((p) => {
          const pn = normalizeCourseCode(p);
          return expandedQueued.has(pn) || expandedQueued.has(getCourseBaseCode(pn));
        });
        if (!alreadySat) {
          const picked = pickBestClauseOption(
            clause.anyOf,
            queuedCodes,
            excludedSet,
            prefs,
            true,
          );
          if (picked) {
            enqueueWithPrereqs(
              picked,
              `Prerequisite required before ${code}.`,
              [`Prerequisite for ${code}`],
              priority - 10,
              depth + 1,
            );
          }
        }
      }
    }
    if (!queuedCodes.has(code)) {
      queuedCodes.add(code);
      itemMetaByCode.set(code, { why, reqs });
      coreQueue.push({ code, why, reqs, priority });
    }
  };

  const activeGroups = getActiveGroupsForSubplan(spec, resolvedSubplan);
  // Order: admission -> major_core -> upper_div_wi -> tech_electives
  const orderedGroups: CseRequirementGroup[] = [
    ...activeGroups.filter((g) => g.category === "admission"),
    ...activeGroups.filter((g) => g.category === "major_core"),
    ...activeGroups.filter((g) => g.category === "upper_div_wi"),
    ...activeGroups.filter((g) => g.category === "tech_electives"),
  ];

  // Pick satisfied or best branch for an anyOf container
  const chooseAnyOfBranch = (rule: CseRequirementRule): CseRequirementRule | null => {
    if (rule.subRules.length === 0) return null;
    let best: { sr: CseRequirementRule; score: number } | null = null;
    for (let i = 0; i < rule.subRules.length; i++) {
      const sr = rule.subRules[i];
      let matchedCount = 0;
      let totalCount = 0;
      const scanCount = (r: CseRequirementRule) => {
        if (r.subRules.length > 0) {
          r.subRules.forEach(scanCount);
          return;
        }
        for (const cl of r.clauses) {
          totalCount++;
          if (cl.anyOf.some((c) => queuedCodes.has(normalizeCourseCode(c)))) matchedCount++;
        }
      };
      scanCount(sr);
      const ratio = totalCount > 0 ? matchedCount / totalCount : 0;
      const score = ratio * 100 - i * 0.1; // Tie-break towards first catalog option (Preferred)
      if (!best || score > best.score) best = { sr, score };
    }
    return best?.sr ?? rule.subRules[0];
  };

  const poolRequests: Array<{
    rule: CseRequirementRule;
    group: CseRequirementGroup;
    parentRuleId?: string;
  }> = [];

  const collectRuleWork = (
    rule: CseRequirementRule,
    group: CseRequirementGroup,
    parentRuleId?: string,
  ) => {
    if (rule.kind === "note") return;
    if (rule.subRules.length > 0) {
      if (rule.logic === "anyOf") {
        const chosen = chooseAnyOfBranch(rule);
        if (chosen) collectRuleWork(chosen, group, rule.id);
        return;
      }
      // allOf container: if container itself defines an aggregate credit target & children are electives
      for (const sr of rule.subRules) collectRuleWork(sr, group, rule.id);
      if (
        rule.minCredits &&
        rule.minCredits > 0 &&
        group.category === "tech_electives" &&
        !poolRequests.some((p) => p.rule.id === rule.id)
      ) {
        poolRequests.push({ rule, group, parentRuleId });
      }
      return;
    }

    if (rule.kind === "exact_all" || rule.kind === "choose_one") {
      for (const cl of rule.clauses) {
        const already = cl.anyOf.some((c) => queuedCodes.has(normalizeCourseCode(c)));
        if (already) continue;
        const pick = pickBestClauseOption(cl.anyOf, queuedCodes, excludedSet, prefs);
        if (pick) {
          const prio =
            group.category === "admission"
              ? 10
              : extractCourseLevel(pick) <= 2000
                ? 20
                : 30 + Math.floor(extractCourseLevel(pick) / 100);
          enqueueWithPrereqs(
            pick,
            `Required for ${spec.name}: ${group.name} (${rule.name}).`,
            [`${spec.name}: ${group.name}`],
            prio,
          );
        }
      }
      return;
    }

    if (rule.kind === "pool" || rule.kind === "wildcard_pool") {
      poolRequests.push({ rule, group, parentRuleId });
    }
  };

  for (const grp of orderedGroups) {
    for (const rule of grp.rules) {
      collectRuleWork(rule, grp);
    }
  }

  // First-Year Experience (CSE 1001) & First-Year Writing (WRIT 1301)
  if (preEval.outstandingSummary.missingFirstYearExperience && !queuedCodes.has("CSE 1001")) {
    enqueueWithPrereqs(
      "CSE 1001",
      "Required First-Year Experience seminar for CSE students.",
      ["First-Year Experience"],
      5,
    );
  }
  if (preEval.outstandingSummary.missingFirstYearWriting) {
    const fywPick = pickBestClauseOption(
      genEdSpec.writingIntensive.firstYearWritingCourses,
      queuedCodes,
      excludedSet,
      prefs,
    );
    if (fywPick) {
      enqueueWithPrereqs(
        fywPick,
        "Required First-Year Writing course (UMN Liberal Education / Writing).",
        ["First-Year Writing"],
        8,
      );
    }
  }

  // Sort coreQueue by priority then course level then prerequisite count
  coreQueue.sort(
    (a, b) =>
      a.priority - b.priority ||
      extractCourseLevel(a.code) - extractCourseLevel(b.code) ||
      (getCatalogCourse(a.code)?.prerequisites_ast.length ?? 0) -
        (getCatalogCourse(b.code)?.prerequisites_ast.length ?? 0),
  );

  // Multi-pass prerequisite-safe placement of core courses
  let unplaced = [...coreQueue];
  for (let pass = 0; pass < 6 && unplaced.length > 0; pass++) {
    const nextUnplaced: typeof unplaced = [];
    for (const item of unplaced) {
      if (scheduledSet.has(item.code)) continue;
      const ok = placeCourse(item.code, item.why, item.reqs, 0, false);
      if (!ok) nextUnplaced.push(item);
    }
    if (nextUnplaced.length === unplaced.length) break;
    unplaced = nextUnplaced;
  }

  // Step 2: Satisfy pool requirements (Core selections, Labs, Upper-Div WI in major, Technical Electives)
  const needsMajorWi = () => {
    const comb = [
      ...existingCourses,
      ...buckets.flatMap((b) =>
        b.codes.map((c) => ({
          course_code: c,
          title: getCatalogCourse(c)?.title ?? c,
          credits: getCourseCredits(c),
          grade: null,
          term: b.term,
          status: "planned" as const,
          credit_source: "institutional" as const,
          applied_requirements: b.reasons[c]?.reqs ?? [],
        })),
      ),
    ];
    return evaluateCseProgramProgress(comb, spec.programCode, prefs.catalogYear, {
      studentIsTransfer: prefs.studentIsTransfer,
      subplanId: resolvedSubplan,
    });
  };

  // Deduplicate pools and skip already-satisfied credit targets dynamically
  const handledRuleIds = new Set<string>();
  const scorePoolCandidate = (
    cat: CatalogCourse,
    needUpperWi: boolean,
  ): number => {
    let score = 0;
    if (isResearchOrHonorsSpecial(cat, cat.code)) score -= 60;
    const lvl = extractCourseLevel(cat.code);
    if (lvl === 4000) score += 14;
    else if (lvl === 3000) score += 10;
    else if (lvl === 5000) score += 4;
    else if (lvl >= 8000 || lvl === 0) score -= 80;

    if (needUpperWi && (cat.is_writing_intensive || /\dW$/.test(cat.code))) {
      score += 55;
    }
    const prereqCheck = arePrerequisitesMet(cat.code, scheduledSet, scheduledSet);
    if (prereqCheck.met) score += 35;
    else score -= 45;

    if (cat.typical_offerings.includes("Fall") && cat.typical_offerings.includes("Spring")) {
      score += 5;
    }
    if (cat.grade_stats?.avg_gpa != null) {
      score += cat.grade_stats.avg_gpa * 4;
    }
    const hay = `${cat.code} ${cat.title} ${cat.description}`.toLowerCase();
    for (const fav of prefs.favoriteSubjects) {
      if (fav.trim() && hay.includes(fav.trim().toLowerCase())) score += 16;
    }
    for (const dis of prefs.dislikedSubjects) {
      if (dis.trim() && hay.includes(dis.trim().toLowerCase())) score -= 80;
    }
    return score;
  };

  const findEvalNodeById = (
    nodes: DegreeEvaluationResult["categories"],
    ruleId: string,
    ruleName?: string,
  ): DegreeEvaluationResult["categories"][number] | null => {
    const byId = (
      list: DegreeEvaluationResult["categories"],
    ): DegreeEvaluationResult["categories"][number] | null => {
      for (const n of list) {
        if (n.id === ruleId) return n;
        if (n.children && n.children.length > 0) {
          const hit = byId(n.children);
          if (hit) return hit;
        }
      }
      return null;
    };
    const direct = byId(nodes);
    if (direct || !ruleName) return direct;

    const targetLower = ruleName.trim().toLowerCase();
    const byName = (
      list: DegreeEvaluationResult["categories"],
    ): DegreeEvaluationResult["categories"][number] | null => {
      for (const n of list) {
        if (n.title.trim().toLowerCase() === targetLower) return n;
        if (n.children && n.children.length > 0) {
          const hit = byName(n.children);
          if (hit) return hit;
        }
      }
      return null;
    };
    return byName(nodes);
  };

  const sortedPoolRequests = [...poolRequests].sort(
    (a, b) =>
      getRuleSpecificityPriority(a.rule) - getRuleSpecificityPriority(b.rule),
  );

  for (const { rule, group, parentRuleId } of sortedPoolRequests) {
    if (handledRuleIds.has(rule.id)) continue;
    handledRuleIds.add(rule.id);

    for (let iter = 0; iter < 14; iter++) {
      const curEval = needsMajorWi();
      if (group.category === "upper_div_wi" && !curEval.outstandingSummary.missingUpperDivMajorWi) {
        break;
      }
      if (parentRuleId) {
        const parentNode = findEvalNodeById(curEval.categories, parentRuleId);
        if (
          parentNode &&
          (parentNode.status === "complete" || parentNode.status === "in_progress")
        ) {
          break;
        }
      }

      const evalNode = findEvalNodeById(curEval.categories, rule.id, rule.name);
      if (evalNode) {
        if (
          evalNode.status === "complete" ||
          evalNode.status === "in_progress" ||
          (evalNode.remainingCredits <= 0 && evalNode.remainingCount <= 0)
        ) {
          break;
        }
      } else {
        const matchingScheduled = Array.from(scheduledSet).filter((c) => ruleMatchesCourse(rule, c));
        const curCredits = matchingScheduled.reduce((s, c) => s + getCourseCredits(c), 0);
        const targetCredits =
          rule.minCredits && rule.minCredits > 0
            ? rule.minCredits
            : rule.minCourses && rule.minCourses > 0
              ? rule.minCourses * 3
              : group.category === "upper_div_wi"
                ? 3
                : 0;
        const targetCount = rule.minCourses ?? (group.category === "upper_div_wi" ? 1 : 0);
        if (
          (targetCredits > 0 ? curCredits >= targetCredits : matchingScheduled.length > 0) &&
          (targetCount > 0 ? matchingScheduled.length >= targetCount : true)
        ) {
          break;
        }
        if (targetCredits === 0 && targetCount === 0) break;
      }

      const rawCandidates = getPoolCandidates(rule).filter((c) => extractCourseLevel(c.code) < 8000);
      const scoreMap = new Map<string, number>();
      const needWi = curEval.outstandingSummary.missingUpperDivMajorWi;
      for (const cat of rawCandidates) {
        scoreMap.set(cat.code, scorePoolCandidate(cat, needWi));
      }
      const candidates = rawCandidates.sort(
        (a, b) => (scoreMap.get(b.code) ?? 0) - (scoreMap.get(a.code) ?? 0),
      );

      let placedOne = false;
      for (const cat of candidates) {
        const ok = placePoolLeastLoaded(
          cat.code,
          `Satisfies ${spec.name}: ${rule.name || group.name}.`,
          [`${spec.name}: ${group.name}`],
          0,
          false,
        );
        if (ok) {
          placedOne = true;
          break;
        }
      }
      if (!placedOne) break;
    }
  }

  // Step 3: Remaining LibEds (multi-theme optimizer matching EE) + Remaining Degree/Major credits
  let midEval = needsMajorWi();
  const areaIdByTagId: Record<string, string> = {
    "libed-bio": "le-bio",
    "libed-phys": "le-phys",
    "libed-hist": "le-hist",
    "libed-soc": "le-soc",
    "libed-ah": "le-arts",
    "libed-lit": "le-lit",
    "libed-math": "le-math",
    "libed-rpj": "le-rpj",
    "libed-env": "le-env",
    "libed-gp": "le-gp",
    "libed-ts": "le-ts",
  };
  const multiThemeHelpers = [
    "ARTS 1001",
    "GEOG 1403",
    "HIST 1307W",
    "ECON 1101",
    "SOC 1001",
    "PSY 1001",
    "CSCI 1001",
  ];
  for (const helper of multiThemeHelpers) {
    if (midEval.outstandingSummary.missingLibEdAreas.length === 0) break;
    const norm = normalizeCourseCode(helper);
    if (scheduledSet.has(norm) || excludedSet.has(norm)) continue;
    const helperTags = getApprovedRequirementTagsForProgram(
      norm,
      spec.programCode,
      prefs.catalogYear,
      resolvedSubplan,
    );
    const missingIds = new Set(midEval.outstandingSummary.missingLibEdAreas.map((a) => a.id));
    const matchedHelperTags = helperTags.filter((t) =>
      missingIds.has(areaIdByTagId[t.id] ?? t.id),
    );
    if (matchedHelperTags.length === 0) continue;
    if (
      placePoolLeastLoaded(
        norm,
        `Covers ${matchedHelperTags.length} UMN Liberal Education requirement(s) together.`,
        matchedHelperTags.map((t) => t.label),
        0,
        false,
      )
    ) {
      midEval = needsMajorWi();
    }
  }

  for (const area of midEval.outstandingSummary.missingLibEdAreas) {
    const defaultNorm = normalizeCourseCode(area.defaultPlaceholderCode);
    const fallbackCode =
      !scheduledSet.has(defaultNorm) && !excludedSet.has(defaultNorm)
        ? defaultNorm
        : `LE-${area.id.replace(/^le-/, "").toUpperCase()}`;
    placePoolLeastLoaded(
      fallbackCode,
      `Satisfies Liberal Education (${area.name}).`,
      [`Liberal Education: ${area.name}`],
      0,
      true,
    );
  }

  // Fill any remaining Upper-Division Writing Intensive requirement in major
  midEval = needsMajorWi();
  if (midEval.outstandingSummary.missingUpperDivMajorWi || midEval.outstandingSummary.remainingUpperDivWiCount > 0) {
    const rawWiCandidates = getAllCatalogCourses().filter(
      (cat) =>
        !scheduledSet.has(cat.code) &&
        !excludedSet.has(cat.code) &&
        extractCourseLevel(cat.code) >= 3000 &&
        extractCourseLevel(cat.code) < 6000 &&
        (cat.is_writing_intensive || /\dW$/.test(cat.code)),
    );
    const wiScoreMap = new Map<string, number>();
    for (const cat of rawWiCandidates) {
      wiScoreMap.set(cat.code, scorePoolCandidate(cat, true));
    }
    const wiCandidates = rawWiCandidates.sort(
      (a, b) =>
        (a.department === spec.departmentName ? -1 : 1) -
          (b.department === spec.departmentName ? -1 : 1) ||
        (wiScoreMap.get(b.code) ?? 0) - (wiScoreMap.get(a.code) ?? 0),
    );
    for (const cat of wiCandidates) {
      if (
        placePoolLeastLoaded(
          cat.code,
          `Satisfies Upper-Division Writing Intensive requirement.`,
          ["Writing Intensive"],
          0,
          false,
        )
      ) {
        break;
      }
    }
  }

  // Top up Major Credits & Total Degree Credits if short
  for (let top = 0; top < 12; top++) {
    midEval = needsMajorWi();
    const needMaj = midEval.outstandingSummary.remainingMajorCreditsNeeded;
    const needDeg = midEval.outstandingSummary.remainingTotalDegreeCreditsNeeded;
    if (needMaj <= 0 && needDeg <= 0) break;

    if (needMaj > 0) {
      const rawMajCands = getAllCatalogCourses().filter(
        (cat) =>
          !scheduledSet.has(cat.code) &&
          !excludedSet.has(cat.code) &&
          extractCourseLevel(cat.code) >= 3000 &&
          extractCourseLevel(cat.code) < 6000 &&
          getApprovedRequirementTagsForProgram(
            cat.code,
            spec.programCode,
            prefs.catalogYear,
            resolvedSubplan,
          ).some((t) => !t.id.startsWith("libed-")),
      );
      const majScoreMap = new Map<string, number>();
      for (const cat of rawMajCands) {
        majScoreMap.set(cat.code, scorePoolCandidate(cat, false));
      }
      const majCands = rawMajCands.sort(
        (a, b) => (majScoreMap.get(b.code) ?? 0) - (majScoreMap.get(a.code) ?? 0),
      );

      let placed = false;
      for (const cat of majCands) {
        if (
          placePoolLeastLoaded(
            cat.code,
            `Elective toward ${spec.thresholds.majorCredits} minimum program credits.`,
            [`${spec.name} Major Credit`],
            0,
            false,
          )
        ) {
          placed = true;
          break;
        }
      }
      if (!placed) break;
    } else if (needDeg > 0) {
      const phCode = `GEN-ELEC-${top + 1}`;
      if (
        !placePoolLeastLoaded(
          phCode,
          `General 3-credit elective toward ${spec.thresholds.totalDegreeCredits} total degree credits.`,
          ["Total Degree Credits"],
          0,
          true,
        )
      ) {
        break;
      }
    }
  }

  // Variance-minimizing load rebalance across regular semesters
  const regularIndices = buckets
    .map((b, idx) => (b.season !== "Summer" ? idx : -1))
    .filter((idx) => idx >= 0);

  if (regularIndices.length >= 2) {
    const initiallyPrereqValid = new Map<string, boolean>();
    const prereqDepSetByCourse = new Map<string, Set<string>>();
    for (let k = 0; k < buckets.length; k++) {
      const prior = getCompletedBefore(k);
      const currentSet = new Set(buckets[k].codes);
      for (const code of buckets[k].codes) {
        const reason = buckets[k].reasons[code];
        const met =
          Boolean(reason?.isPlaceholder) ||
          arePrerequisitesMet(code, prior, currentSet).met;
        initiallyPrereqValid.set(code, met);
        if (!reason?.isPlaceholder) {
          const cat = getCatalogCourse(code);
          const deps = new Set<string>();
          for (const cl of cat?.prerequisites_ast ?? []) {
            for (const dep of cl.anyOf) deps.add(normalizeCourseCode(dep));
          }
          prereqDepSetByCourse.set(code, deps);
        }
      }
    }

    const canKeepAllValidPrereqs = (
      movedCode: string,
      srcIdx: number,
      dstIdx: number,
    ): boolean => {
      const movedReason = buckets[dstIdx].reasons[movedCode];
      if (!movedReason?.isPlaceholder) {
        const dstPrior = getCompletedBefore(dstIdx);
        const dstSet = new Set(buckets[dstIdx].codes);
        if (!arePrerequisitesMet(movedCode, dstPrior, dstSet).met) {
          return false;
        }
      }
      // If moved earlier, other courses' prior sets only grow (never break).
      if (dstIdx < srcIdx) return true;

      // Moved later: only check courses in [srcIdx..dstIdx] whose prerequisites reference movedCode.
      for (let k = srcIdx; k <= dstIdx; k++) {
        const currentSet = new Set(buckets[k].codes);
        let prior: Set<string> | null = null;
        for (const code of buckets[k].codes) {
          if (code === movedCode) continue;
          const reason = buckets[k].reasons[code];
          if (reason?.isPlaceholder) continue;
          if (initiallyPrereqValid.get(code) !== true) continue;
          if (!prereqDepSetByCourse.get(code)?.has(movedCode)) continue;
          if (!prior) prior = getCompletedBefore(k);
          if (!arePrerequisitesMet(code, prior, currentSet).met) {
            return false;
          }
        }
      }
      return true;
    };

    for (let step = 0; step < 64; step++) {
      let bestMove: {
        srcIdx: number;
        dstIdx: number;
        code: string;
        cr: number;
        gain: number;
        tieWeight: number;
      } | null = null;

      for (const srcIdx of regularIndices) {
        const srcBucket = buckets[srcIdx];
        for (const code of [...srcBucket.codes]) {
          const reason = srcBucket.reasons[code];
          if (!reason || reason.locked || reason.alreadyEnrolled) continue;
          const cr = reason.isPlaceholder ? 3 : getCourseCredits(code);
          const cat = reason.isPlaceholder ? undefined : getCatalogCourse(code);

          for (const dstIdx of regularIndices) {
            if (dstIdx === srcIdx) continue;
            const dstBucket = buckets[dstIdx];
            if (dstBucket.codes.includes(code)) continue;
            if (!reason.isPlaceholder && !isOfferedInSeason(cat, dstBucket.season)) continue;
            if (dstBucket.credits + cr > prefs.maxCreditsPerSemester) continue;

            const gain = Number((srcBucket.credits - dstBucket.credits - cr).toFixed(2));
            if (gain <= 0.01) continue;

            const pos = srcBucket.codes.indexOf(code);
            srcBucket.codes.splice(pos, 1);
            delete srcBucket.reasons[code];
            dstBucket.codes.push(code);
            dstBucket.reasons[code] = reason;

            const valid = canKeepAllValidPrereqs(code, srcIdx, dstIdx);

            dstBucket.codes.pop();
            delete dstBucket.reasons[code];
            srcBucket.codes.splice(pos, 0, code);
            srcBucket.reasons[code] = reason;

            if (!valid) continue;

            const tieWeight = reason.isPlaceholder ? 2 : 1;
            if (
              !bestMove ||
              gain > bestMove.gain + 0.01 ||
              (Math.abs(gain - bestMove.gain) <= 0.01 && tieWeight > bestMove.tieWeight)
            ) {
              bestMove = { srcIdx, dstIdx, code, cr, gain, tieWeight };
            }
          }
        }
      }

      if (!bestMove) break;
      const srcBucket = buckets[bestMove.srcIdx];
      const dstBucket = buckets[bestMove.dstIdx];
      const reason = srcBucket.reasons[bestMove.code];
      const pos = srcBucket.codes.indexOf(bestMove.code);
      srcBucket.codes.splice(pos, 1);
      delete srcBucket.reasons[bestMove.code];
      srcBucket.credits = Number((srcBucket.credits - bestMove.cr).toFixed(2));
      dstBucket.codes.push(bestMove.code);
      dstBucket.reasons[bestMove.code] = reason;
      dstBucket.credits = Number((dstBucket.credits + bestMove.cr).toFixed(2));
    }
  }

  // Final evaluation & formatting
  const postEval = needsMajorWi();
  const dedupedNotes = collectCseFeasibilityNotes(postEval, spec, feasibilityNotes);
  const isFeasible = dedupedNotes.length === 0;

  const semesters: PlannedSemester[] = buckets.map((b, idx) => {
    const prior = getCompletedBefore(idx);
    const currentSet = new Set(b.codes);
    const items: PlannedCourseItem[] = b.codes.map((code) => {
      const r = b.reasons[code];
      const cat = r.isPlaceholder ? undefined : getCatalogCourse(code);
      const prereq = r.isPlaceholder
        ? { met: true, missingStrict: [], missingConcurrent: [] }
        : arePrerequisitesMet(code, prior, currentSet);
      return {
        courseCode: code,
        title: cat?.title ?? code,
        credits: r.isPlaceholder ? 3 : getCourseCredits(code),
        satisfiesRequirements: r.reqs,
        whyRecommended: r.why,
        prerequisites: cat?.prerequisites_raw || "None listed",
        prerequisitesMet: prereq.met,
        offeringPattern: cat?.typical_offerings_label || "Fall / Spring (Placeholder)",
        offeringConfidence: cat?.offering_confidence ?? "unverified",
        gradeStats: cat?.grade_stats ?? null,
        locked: r.locked,
        isPlaceholder: r.isPlaceholder,
        alreadyEnrolled: r.alreadyEnrolled,
      };
    });
    return {
      term: b.term,
      season: b.season,
      year: b.year,
      totalCredits: Number(b.credits.toFixed(2)),
      courses: items,
    };
  });

  const totalPlannedCredits = Number(
    semesters.reduce((sum, s) => sum + s.totalCredits, 0).toFixed(2),
  );

  return {
    programCode: spec.programCode,
    subplanId: resolvedSubplan,
    strategy: prefs.strategy,
    catalogYear: postEval.catalogYear,
    targetGradTerm: prefs.targetGradTerm,
    maxCreditsPerSemester: prefs.maxCreditsPerSemester,
    isFeasible,
    feasibilityNotes: dedupedNotes,
    semesters,
    totalPlannedCredits,
    prePlanEvaluation: preEval,
    postPlanEvaluation: postEval,
    generatedAt: prefs.generatedAt ?? "deterministic",
  };
}
