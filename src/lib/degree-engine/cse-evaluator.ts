import {
  extractCourseLevel,
  getAllCatalogCourses,
  getCatalogCourse,
  normalizeCourseCode,
} from "@/lib/catalog";
import { getDegreeProgramSpec } from "@/data/umn-ee-catalog-rules";
import { parseProgramSelectionKey, DEFAULT_PROGRAM_CODE } from "@/data/cse-majors";
import {
  getActiveGroupsForSubplan,
  getCseProgramSpec,
  isCoursePartOfProgramMajor,
  ruleMatchesCourse,
  type CseProgramSpec,
  type CseRequirementGroup,
  type CseRequirementRule,
} from "@/data/cse-program-specs";
import type {
  DegreeEvaluationResult,
  EvalStatus,
  EvaluatedRequirementNode,
  StudentCourseInput,
} from "@/lib/degree-engine/evaluator";

const PASSING_GRADES = new Set([
  "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D",
  "S", "P", "CR", "T1", "T2", "T3", "T4", "T5", "TR", "TA", "TB", "TC",
]);

const MAJOR_PASSING_GRADES = new Set([
  "A", "A-", "B+", "B", "B-", "C+", "C", "C-",
  "T1", "T2", "T3", "T4", "T5", "TR", "TA", "TB", "TC",
]);

const SN_ONLY_COURSES = new Set(["CSE 1001", "EE 4981H", "EE 4982V"]);

function isPassingOverall(c: StudentCourseInput): boolean {
  if (c.status === "needs_review") return false;
  if (c.status === "in_progress" || c.status === "planned") return true;
  if (!c.grade) return true;
  const g = c.grade.trim().toUpperCase();
  if (/^T[0-9A-Z]*$/.test(g)) return true;
  return PASSING_GRADES.has(g);
}

function isPassingMajor(c: StudentCourseInput): boolean {
  if (!isPassingOverall(c)) return false;
  if (c.status === "in_progress" || c.status === "planned") return true;
  if (!c.grade) return true;
  const g = c.grade.trim().toUpperCase();
  if (/^T[0-9A-Z]*$/.test(g)) return true;
  if (g === "S" && SN_ONLY_COURSES.has(normalizeCourseCode(c.course_code))) return true;
  return MAJOR_PASSING_GRADES.has(g);
}

function deriveStatus(earned: number, ip: number, required: number): EvalStatus {
  if (required <= 0) return "complete";
  if (earned >= required) return "complete";
  if (earned + ip >= required) return "in_progress";
  if (earned > 0 || ip > 0) return "partial";
  return "incomplete";
}

function toNodeItem(c: StudentCourseInput) {
  return {
    course_code: c.course_code,
    title: c.title || getCatalogCourse(c.course_code)?.title || c.course_code,
    credits: c.credits,
    status: (c.status === "needs_review" ? "completed" : c.status) as
      | "completed"
      | "in_progress"
      | "planned",
    term: c.term,
    grade: c.grade,
  };
}

const ruleEligibleCache = new Map<string, string[]>();

function collectRuleEligibleOptions(
  rule: CseRequirementRule,
  programCode = "",
): string[] {
  const cacheKey = `${programCode}:${rule.id}`;
  const cached = ruleEligibleCache.get(cacheKey);
  if (cached) return cached;

  const out: string[] = [];
  for (const cl of rule.clauses) {
    for (const c of cl.anyOf) out.push(c);
  }
  if (rule.wildcardPrefixes.length > 0) {
    for (const cat of getAllCatalogCourses()) {
      if (rule.wildcardPrefixes.some((p) => cat.code.startsWith(p))) {
        out.push(cat.code);
      }
    }
  }
  for (const sr of rule.subRules) {
    out.push(...collectRuleEligibleOptions(sr, programCode));
  }
  const deduped = Array.from(new Set(out));
  ruleEligibleCache.set(cacheKey, deduped);
  return deduped;
}

function estimateRuleCredits(rule: CseRequirementRule): number {
  if (rule.minCredits && rule.minCredits > 0) return rule.minCredits;
  if (rule.kind === "exact_all") {
    return rule.clauses.reduce((s, cl) => {
      const cat = getCatalogCourse(cl.anyOf[0]);
      return s + (cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 3);
    }, 0);
  }
  if (rule.kind === "choose_one") {
    const first = rule.clauses[0]?.anyOf[0];
    const cat = first ? getCatalogCourse(first) : undefined;
    return cat?.credits_min && cat.credits_min > 0 ? cat.credits_min : 4;
  }
  if (rule.minCourses && rule.minCourses > 0) return rule.minCourses * 3;
  if (rule.subRules.length > 0) {
    if (rule.logic === "anyOf") {
      return estimateRuleCredits(rule.subRules[0]);
    }
    return rule.subRules.reduce((s, sr) => s + estimateRuleCredits(sr), 0);
  }
  return 0;
}

export function evaluateCseProgramProgress(
  inputCourses: StudentCourseInput[],
  programCodeOrKey: string,
  catalogYear?: string | null,
  options?: {
    studentIsTransfer?: boolean;
    subplanId?: string | null;
  },
): DegreeEvaluationResult {
  const { programCode, subplanId: parsedSubplan } = parseProgramSelectionKey(programCodeOrKey);
  const spec: CseProgramSpec =
    getCseProgramSpec(programCode) ?? getCseProgramSpec("019627107")!;
  const resolvedSubplan = options?.subplanId ?? parsedSubplan ?? spec.defaultSubplanId;
  const resolvedCatalogYear = catalogYear || "Fall 2026";
  const genEdSpec = getDegreeProgramSpec(resolvedCatalogYear);

  const ambiguousCourses = inputCourses.filter((c) => c.status === "needs_review");

  const activeByCode = new Map<string, StudentCourseInput>();
  for (const raw of inputCourses) {
    if (!isPassingOverall(raw)) continue;
    const norm = normalizeCourseCode(raw.course_code);
    const normalized: StudentCourseInput = {
      ...raw,
      course_code: norm,
      credits: Number(raw.credits) || 0,
    };
    const prev = activeByCode.get(norm);
    if (!prev || (prev.status !== "completed" && normalized.status === "completed")) {
      activeByCode.set(norm, normalized);
    }
  }
  const activeList = Array.from(activeByCode.values());

  // Credits summary
  let earnedDegreeCredits = 0;
  let ipDegreeCredits = 0;
  let umnEarned = 0;
  let umnIp = 0;
  let sGradeCreditsUsed = 0;

  for (const c of activeList) {
    if (c.status === "completed") {
      earnedDegreeCredits += c.credits;
      if (c.credit_source === "institutional") umnEarned += c.credits;
      if (c.grade?.trim().toUpperCase() === "S" && !SN_ONLY_COURSES.has(c.course_code)) {
        sGradeCreditsUsed += c.credits;
      }
    } else {
      ipDegreeCredits += c.credits;
      if (c.credit_source === "institutional") umnIp += c.credits;
    }
  }
  earnedDegreeCredits = Number(earnedDegreeCredits.toFixed(2));
  ipDegreeCredits = Number(ipDegreeCredits.toFixed(2));
  umnEarned = Number(umnEarned.toFixed(2));
  umnIp = Number(umnIp.toFixed(2));

  const majorValidMap = new Map<string, StudentCourseInput>();
  for (const c of activeList) {
    if (isPassingMajor(c)) majorValidMap.set(c.course_code, c);
  }

  const assignedMajorCodes = new Set<string>();
  const missingRequiredCourses: string[] = [];
  let remainingTechElectiveCreditsNeeded = 0;

  const evalRule = (
    rule: CseRequirementRule,
    groupCategory: CseRequirementGroup["category"],
    allowOverlapWithAssigned: boolean,
  ): {
    node: EvaluatedRequirementNode;
    missingReqs: string[];
    missingCredits: number;
  } => {
    const nodeCat: EvaluatedRequirementNode["category"] =
      groupCategory === "admission"
        ? "admission"
        : groupCategory === "tech_electives"
          ? "tech_electives"
          : groupCategory === "upper_div_wi"
            ? "liberal_education"
            : "required_ee";

    // Container rule with subRules
    if (rule.subRules.length > 0) {
      if (rule.logic === "anyOf") {
        // Pick the best-matched child branch (do not consume courses from unselected branches)
        let bestEval: {
          sub: CseRequirementRule;
          res: ReturnType<typeof evalRule>;
          score: number;
        } | null = null;
        for (const sr of rule.subRules) {
          // Dry-pass score using read-only snapshot of assignedMajorCodes
          const saved = new Set(assignedMajorCodes);
          const trial = evalRule(sr, groupCategory, true);
          assignedMajorCodes.clear();
          for (const k of saved) assignedMajorCodes.add(k);

          const ratio =
            trial.node.requiredCredits && trial.node.requiredCredits > 0
              ? (trial.node.earnedCredits + trial.node.inProgressCredits) /
                trial.node.requiredCredits
              : trial.node.status === "complete" || trial.node.status === "in_progress"
                ? 1
                : trial.node.earnedCount + trial.node.inProgressCount > 0
                  ? 0.5
                  : 0;
          if (!bestEval || ratio > bestEval.score) {
            bestEval = { sub: sr, res: trial, score: ratio };
          }
        }

        const chosen = bestEval
          ? evalRule(bestEval.sub, groupCategory, allowOverlapWithAssigned)
          : null;
        const children = chosen ? [chosen.node] : [];
        const earned = chosen?.node.earnedCredits ?? 0;
        const ip = chosen?.node.inProgressCredits ?? 0;
        const reqCr = rule.minCredits ?? chosen?.node.requiredCredits ?? null;
        const remCr = reqCr != null ? Math.max(0, Number((reqCr - earned - ip).toFixed(2))) : chosen?.missingCredits ?? 0;

        return {
          node: {
            id: rule.id,
            title: rule.name,
            category: nodeCat,
            status: chosen?.node.status ?? "incomplete",
            earnedCredits: earned,
            inProgressCredits: ip,
            requiredCredits: reqCr,
            remainingCredits: remCr,
            earnedCount: chosen?.node.earnedCount ?? 0,
            inProgressCount: chosen?.node.inProgressCount ?? 0,
            requiredCount: chosen?.node.requiredCount ?? null,
            remainingCount: chosen?.node.remainingCount ?? 0,
            satisfiedBy: chosen?.node.satisfiedBy ?? [],
            eligibleOptions: collectRuleEligibleOptions(rule, spec.programCode).slice(0, 60),
            notes: rule.notes ? [rule.notes] : [],
            sourceUrl: spec.sourceUrl,
            children,
          },
          missingReqs: chosen?.missingReqs ?? [],
          missingCredits: remCr,
        };
      }

      // allOf group
      const childResults = rule.subRules.map((sr) =>
        evalRule(sr, groupCategory, allowOverlapWithAssigned),
      );
      const children = childResults.map((c) => c.node);
      const earned = Number(children.reduce((s, n) => s + n.earnedCredits, 0).toFixed(2));
      const ip = Number(children.reduce((s, n) => s + n.inProgressCredits, 0).toFixed(2));
      const childReqSum = children.reduce((s, n) => s + (n.requiredCredits ?? 0), 0);
      const reqCr =
        rule.minCredits && rule.minCredits > 0
          ? rule.minCredits
          : childReqSum > 0
            ? childReqSum
            : null;
      const remCr =
        reqCr != null ? Math.max(0, Number((reqCr - earned - ip).toFixed(2))) : 0;

      const allComplete =
        (reqCr != null ? earned >= reqCr : true) &&
        children.every((n) => n.status === "complete");
      const allCovered =
        (reqCr != null ? earned + ip >= reqCr : true) &&
        children.every((n) => n.status === "complete" || n.status === "in_progress");

      const status: EvalStatus = allComplete
        ? "complete"
        : allCovered
          ? "in_progress"
          : earned + ip > 0 || children.some((n) => n.earnedCount + n.inProgressCount > 0)
            ? "partial"
            : "incomplete";

      return {
        node: {
          id: rule.id,
          title: rule.name,
          category: nodeCat,
          status,
          earnedCredits: earned,
          inProgressCredits: ip,
          requiredCredits: reqCr,
          remainingCredits: remCr,
          earnedCount: children.reduce((s, n) => s + n.earnedCount, 0),
          inProgressCount: children.reduce((s, n) => s + n.inProgressCount, 0),
          requiredCount: children.reduce((s, n) => s + (n.requiredCount ?? 0), 0) || null,
          remainingCount: children.reduce((s, n) => s + n.remainingCount, 0),
          satisfiedBy: [],
          eligibleOptions: [],
          notes: rule.notes ? [rule.notes] : [],
          sourceUrl: spec.sourceUrl,
          children,
        },
        missingReqs: childResults.flatMap((c) => c.missingReqs),
        missingCredits:
          groupCategory === "tech_electives"
            ? Math.max(remCr, childResults.reduce((s, c) => s + c.missingCredits, 0))
            : childResults.reduce((s, c) => s + c.missingCredits, 0),
      };
    }

    // Leaf rule: note
    if (rule.kind === "note") {
      return {
        node: {
          id: rule.id,
          title: rule.name,
          category: nodeCat,
          status: "complete",
          earnedCredits: 0,
          inProgressCredits: 0,
          requiredCredits: null,
          remainingCredits: 0,
          earnedCount: 0,
          inProgressCount: 0,
          requiredCount: null,
          remainingCount: 0,
          satisfiedBy: [],
          eligibleOptions: [],
          notes: rule.notes ? [rule.notes] : [],
          sourceUrl: spec.sourceUrl,
        },
        missingReqs: [],
        missingCredits: 0,
      };
    }

    // Leaf rule: exact_all or choose_one
    if (rule.kind === "exact_all" || rule.kind === "choose_one") {
      const matchedCourses: StudentCourseInput[] = [];
      const missing: string[] = [];

      for (const cl of rule.clauses) {
        const match = cl.anyOf.map((code) => majorValidMap.get(code)).find(Boolean);
        if (match) {
          matchedCourses.push(match);
          if (!allowOverlapWithAssigned) assignedMajorCodes.add(match.course_code);
        } else if (cl.anyOf.length > 0) {
          missing.push(cl.anyOf[0]);
        }
      }

      const dedupMatched = Array.from(
        new Map(matchedCourses.map((c) => [c.course_code, c])).values(),
      );
      const earnedCr = Number(
        dedupMatched
          .filter((c) => c.status === "completed")
          .reduce((s, c) => s + c.credits, 0)
          .toFixed(2),
      );
      const ipCr = Number(
        dedupMatched
          .filter((c) => c.status !== "completed")
          .reduce((s, c) => s + c.credits, 0)
          .toFixed(2),
      );
      const reqCount = rule.clauses.length;
      const reqCredits = estimateRuleCredits(rule);
      const allFound = missing.length === 0 && dedupMatched.length >= reqCount;
      const remCredits = allFound
        ? 0
        : Math.max(0, Number((reqCredits - earnedCr - ipCr).toFixed(2)));

      const status: EvalStatus = allFound
        ? deriveStatus(earnedCr, ipCr, Math.max(reqCredits, earnedCr))
        : earnedCr + ipCr > 0
          ? "partial"
          : "incomplete";

      return {
        node: {
          id: rule.id,
          title: rule.name,
          category: nodeCat,
          status,
          earnedCredits: earnedCr,
          inProgressCredits: ipCr,
          requiredCredits: reqCredits,
          remainingCredits: remCredits,
          earnedCount: dedupMatched.filter((c) => c.status === "completed").length,
          inProgressCount: dedupMatched.filter((c) => c.status !== "completed").length,
          requiredCount: reqCount,
          remainingCount: missing.length,
          satisfiedBy: dedupMatched.map(toNodeItem),
          eligibleOptions: collectRuleEligibleOptions(rule, spec.programCode).slice(0, 60),
          notes: rule.notes ? [rule.notes] : [],
          sourceUrl: spec.sourceUrl,
        },
        missingReqs: missing,
        missingCredits: remCredits,
      };
    }

    // Leaf rule: pool / wildcard_pool
    const matchedPool: StudentCourseInput[] = [];
    for (const c of activeList) {
      if (!isPassingMajor(c)) continue;
      if (!allowOverlapWithAssigned && assignedMajorCodes.has(c.course_code)) continue;
      if (ruleMatchesCourse(rule, c.course_code)) {
        matchedPool.push(c);
        if (!allowOverlapWithAssigned) assignedMajorCodes.add(c.course_code);
      }
    }

    const earnedCr = Number(
      matchedPool
        .filter((c) => c.status === "completed")
        .reduce((s, c) => s + c.credits, 0)
        .toFixed(2),
    );
    const ipCr = Number(
      matchedPool
        .filter((c) => c.status !== "completed")
        .reduce((s, c) => s + c.credits, 0)
        .toFixed(2),
    );
    const reqCredits = rule.minCredits ?? (rule.minCourses ? rule.minCourses * 3 : null);
    const reqCount = rule.minCourses ?? (groupCategory === "upper_div_wi" ? 1 : null);

    const creditsSatisfied =
      reqCredits != null ? earnedCr + ipCr >= reqCredits : true;
    const countSatisfied =
      reqCount != null ? matchedPool.length >= reqCount : true;
    const allSatisfied =
      creditsSatisfied &&
      countSatisfied &&
      (reqCredits != null || reqCount != null || matchedPool.length > 0);

    const earnedComplete =
      (reqCredits != null ? earnedCr >= reqCredits : true) &&
      (reqCount != null
        ? matchedPool.filter((c) => c.status === "completed").length >= reqCount
        : true) &&
      (reqCredits != null || reqCount != null || matchedPool.some((c) => c.status === "completed"));

    const remCredits =
      reqCredits != null ? Math.max(0, Number((reqCredits - earnedCr - ipCr).toFixed(2))) : 0;
    const remCount =
      reqCount != null ? Math.max(0, reqCount - matchedPool.length) : 0;

    const status: EvalStatus = earnedComplete
      ? "complete"
      : allSatisfied
        ? "in_progress"
        : earnedCr + ipCr > 0 || matchedPool.length > 0
          ? "partial"
          : "incomplete";

    return {
      node: {
        id: rule.id,
        title: rule.name,
        category: nodeCat,
        status,
        earnedCredits: earnedCr,
        inProgressCredits: ipCr,
        requiredCredits: reqCredits,
        remainingCredits: remCredits,
        earnedCount: matchedPool.filter((c) => c.status === "completed").length,
        inProgressCount: matchedPool.filter((c) => c.status !== "completed").length,
        requiredCount: reqCount,
        remainingCount: remCount,
        satisfiedBy: matchedPool.map(toNodeItem),
        eligibleOptions: collectRuleEligibleOptions(rule, spec.programCode).slice(0, 60),
        notes: rule.notes ? [rule.notes] : [],
        sourceUrl: spec.sourceUrl,
      },
      missingReqs: [],
      missingCredits: remCredits > 0 ? remCredits : remCount * 3,
    };
  };

  // Evaluate active groups in deterministic order: core/admission first (assigning exclusive slots),
  // then upper_div_wi (overlap allowed), then tech_electives (from remaining major courses).
  const activeGroups = getActiveGroupsForSubplan(spec, resolvedSubplan);
  const coreAndAdmission = activeGroups.filter(
    (g) => g.category === "admission" || g.category === "major_core",
  );
  const wiGroups = activeGroups.filter((g) => g.category === "upper_div_wi");
  const electiveGroups = activeGroups.filter((g) => g.category === "tech_electives");

  const buildGroupCategoryNode = (
    grp: CseRequirementGroup,
    allowOverlap: boolean,
  ): EvaluatedRequirementNode => {
    const ruleResults = grp.rules.map((r) => evalRule(r, grp.category, allowOverlap));
    for (const rr of ruleResults) {
      for (const m of rr.missingReqs) missingRequiredCourses.push(m);
      if (grp.category === "tech_electives") {
        remainingTechElectiveCreditsNeeded += rr.missingCredits;
      }
    }
    const children = ruleResults.map((r) => r.node);
    const earned = Number(children.reduce((s, n) => s + n.earnedCredits, 0).toFixed(2));
    const ip = Number(children.reduce((s, n) => s + n.inProgressCredits, 0).toFixed(2));
    const reqSum = children.reduce((s, n) => s + (n.requiredCredits ?? 0), 0);
    const remSum = Number(children.reduce((s, n) => s + n.remainingCredits, 0).toFixed(2));
    const status: EvalStatus = children.every((n) => n.status === "complete")
      ? "complete"
      : children.every((n) => n.status === "complete" || n.status === "in_progress")
        ? "in_progress"
        : earned + ip > 0 || children.some((n) => n.earnedCount + n.inProgressCount > 0)
          ? "partial"
          : "incomplete";

    return {
      id: grp.id,
      title: grp.name,
      category:
        grp.category === "admission"
          ? "admission"
          : grp.category === "tech_electives"
            ? "tech_electives"
            : "required_ee",
      status,
      earnedCredits: earned,
      inProgressCredits: ip,
      requiredCredits: reqSum > 0 ? reqSum : null,
      remainingCredits: remSum,
      earnedCount: children.reduce((s, n) => s + n.earnedCount, 0),
      inProgressCount: children.reduce((s, n) => s + n.inProgressCount, 0),
      requiredCount: children.reduce((s, n) => s + (n.requiredCount ?? 0), 0) || null,
      remainingCount: children.reduce((s, n) => s + n.remainingCount, 0),
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [],
      sourceUrl: spec.sourceUrl,
      children,
    };
  };

  const admissionNodes = coreAndAdmission
    .filter((g) => g.category === "admission")
    .map((g) => buildGroupCategoryNode(g, false));
  const majorCoreNodes = coreAndAdmission
    .filter((g) => g.category === "major_core")
    .map((g) => buildGroupCategoryNode(g, false));
  const electiveNodes = electiveGroups.map((g) => buildGroupCategoryNode(g, false));
  const wiMajorResults = wiGroups.map((g) => buildGroupCategoryNode(g, true));

  // Major & Upper-Division Major credits across assigned + department major courses
  let majorEarnedCr = 0;
  let majorIpCr = 0;
  let upperDivMajorEarned = 0;
  let upperDivMajorIp = 0;
  for (const c of activeList) {
    if (!isPassingMajor(c)) continue;
    const countsInMajor =
      assignedMajorCodes.has(c.course_code) ||
      isCoursePartOfProgramMajor(c.course_code, spec, resolvedSubplan);
    if (!countsInMajor) continue;
    if (c.status === "completed") {
      majorEarnedCr += c.credits;
      if (extractCourseLevel(c.course_code) >= 3000) upperDivMajorEarned += c.credits;
    } else {
      majorIpCr += c.credits;
      if (extractCourseLevel(c.course_code) >= 3000) upperDivMajorIp += c.credits;
    }
  }
  majorEarnedCr = Number(majorEarnedCr.toFixed(2));
  majorIpCr = Number(majorIpCr.toFixed(2));
  upperDivMajorEarned = Number(upperDivMajorEarned.toFixed(2));
  upperDivMajorIp = Number(upperDivMajorIp.toFixed(2));

  const remainingMajorCreditsNeeded = Math.max(
    0,
    Number((spec.thresholds.majorCredits - majorEarnedCr - majorIpCr).toFixed(2)),
  );
  const remainingUpperDivMajorCreditsNeeded = Math.max(
    0,
    Number((spec.thresholds.minUpperDivisionMajorCredits - upperDivMajorEarned - upperDivMajorIp).toFixed(2)),
  );

  // First-Year Experience (CSE 1001)
  const fyeCourse = genEdSpec.firstYearExperience.courses
    .map((c) => majorValidMap.get(c))
    .find(Boolean);
  const missingFye = !fyeCourse && !options?.studentIsTransfer;

  // Writing Intensive & Liberal Education (UMN-wide rules)
  const isTransferApExam = (c: StudentCourseInput) =>
    c.credit_source === "ap_exam" || /^T/i.test((c.grade ?? "").trim());
  const fywCourses = activeList.filter((c) =>
    genEdSpec.writingIntensive.firstYearWritingCourses.includes(c.course_code),
  );
  const hasFirstYearWriting = fywCourses.length > 0;

  const isCourseWi = (c: StudentCourseInput) => {
    if (isTransferApExam(c) || c.credit_source !== "institutional") return false;
    const cat = getCatalogCourse(c.course_code);
    return (
      Boolean(cat?.is_writing_intensive) ||
      /\dW$/.test(c.course_code) ||
      /\dV$/.test(c.course_code) ||
      (c.applied_requirements ?? []).some((r) => /writing intensive/i.test(r))
    );
  };
  const institutionalWiCourses = activeList.filter(isCourseWi);
  const wiMajorCodes = new Set(
    wiGroups.flatMap((g) => g.rules.flatMap((r) => collectRuleEligibleOptions(r, spec.programCode))),
  );
  const upperDivMajorWiCourses = institutionalWiCourses.filter(
    (c) =>
      extractCourseLevel(c.course_code) >= 3000 &&
      (wiMajorCodes.has(c.course_code) ||
        isCoursePartOfProgramMajor(c.course_code, spec, resolvedSubplan)),
  );
  const hasUpperDivMajorWi =
    wiGroups.length === 0
      ? upperDivMajorWiCourses.length > 0 || institutionalWiCourses.some((c) => extractCourseLevel(c.course_code) >= 3000)
      : wiMajorResults.some((n) => n.status === "complete" || n.status === "in_progress") ||
        upperDivMajorWiCourses.length > 0;

  const nonFywWiCount = institutionalWiCourses
    .filter((c) => !genEdSpec.writingIntensive.firstYearWritingCourses.includes(c.course_code))
    .reduce((sum, c) => sum + (genEdSpec.writingIntensive.doubleCountCourses[c.course_code] ?? 1), 0);
  const upperDivWiCount = institutionalWiCourses
    .filter(
      (c) =>
        extractCourseLevel(c.course_code) >= 3000 &&
        !genEdSpec.writingIntensive.firstYearWritingCourses.includes(c.course_code),
    )
    .reduce((sum, c) => sum + (genEdSpec.writingIntensive.doubleCountCourses[c.course_code] ?? 1), 0);
  const totalWiCounted = (hasFirstYearWriting ? 1 : 0) + nonFywWiCount;
  const remainingTotalWiCount = Math.max(
    0,
    genEdSpec.writingIntensive.totalWiCoursesRequired - totalWiCounted,
  );
  const remainingUpperDivWiCount = Math.max(
    0,
    genEdSpec.writingIntensive.minUpperDivisionWi - upperDivWiCount,
  );

  // LibEd matching (same verified UMN TC rules)
  const libEdMatcher: Record<string, (c: StudentCourseInput) => boolean> = {
    "le-arts": (c) =>
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /arts\/humanities/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /arts\/humanities/i.test(r)),
    "le-bio": (c) =>
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /biological sciences/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /biological sciences/i.test(r)),
    "le-phys": (c) =>
      /^(CHEM 1061|CHEM 1071|CHEM 1071H|PHYS 1301|PHYS 1401)/.test(c.course_code) ||
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /physical sciences/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /physical sciences/i.test(r)),
    "le-hist": (c) =>
      /^HIST /.test(c.course_code) ||
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /historical perspectives/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /historical perspectives/i.test(r)),
    "le-soc": (c) =>
      /^(ECON 1101|ECON 1102|PSY 1001)/.test(c.course_code) ||
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /social sciences/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /social sciences/i.test(r)),
    "le-lit": (c) =>
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /literature/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /literature/i.test(r)),
    "le-math": (c) =>
      /^(MATH 1[235]71|CSCI 1001)/.test(c.course_code) ||
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /mathematical thinking/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /mathematical thinking/i.test(r)),
    "le-rpj": (c) =>
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /race, power, and justice/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /race, power, and justice/i.test(r)),
    "le-env": (c) =>
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /the environment/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /environment/i.test(r)),
    "le-gp": (c) =>
      /^ECON 1101/.test(c.course_code) ||
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /global perspectives/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /global perspectives/i.test(r)),
    "le-ts": (c) =>
      c.course_code === "CSCI 1001" ||
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /technology and society/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /technology and society/i.test(r)),
    "le-cle": (c) =>
      (getCatalogCourse(c.course_code)?.lib_ed_tags ?? []).some((t) =>
        /civic life and ethics/i.test(t),
      ) || (c.applied_requirements ?? []).some((r) => /civic life and ethics/i.test(r)),
  };

  const missingLibEdAreas: Array<{ id: string; name: string; defaultPlaceholderCode: string }> = [];
  const libEdChildren: EvaluatedRequirementNode[] = [];
  const allLibEdAreas = [
    ...genEdSpec.liberalEducation.diversifiedCore.map((a) => ({ ...a, kind: "Core" })),
    ...genEdSpec.liberalEducation.designatedThemes.map((a) => ({ ...a, kind: "Theme" })),
  ];
  for (const area of allLibEdAreas) {
    const matcher = libEdMatcher[area.id];
    const matched = matcher ? activeList.filter(matcher) : [];
    if (matched.length === 0) {
      missingLibEdAreas.push({
        id: area.id,
        name: area.name,
        defaultPlaceholderCode: area.defaultPlaceholderCode,
      });
    }
    libEdChildren.push({
      id: area.id,
      title: `${area.kind}: ${area.name}`,
      category: "liberal_education",
      status:
        matched.length === 0
          ? "incomplete"
          : matched.some((m) => m.status === "completed")
            ? "complete"
            : "in_progress",
      earnedCredits: matched.filter((m) => m.status === "completed").reduce((s, m) => s + m.credits, 0),
      inProgressCredits: matched.filter((m) => m.status !== "completed").reduce((s, m) => s + m.credits, 0),
      requiredCredits: null,
      remainingCredits: 0,
      earnedCount: matched.filter((m) => m.status === "completed").length,
      inProgressCount: matched.filter((m) => m.status !== "completed").length,
      requiredCount: 1,
      remainingCount: matched.length === 0 ? 1 : 0,
      satisfiedBy: matched.map(toNodeItem),
      eligibleOptions: [],
      notes: [],
      sourceUrl: genEdSpec.liberalEducation.sourceUrl,
    });
  }

  const uniCreditNodes: EvaluatedRequirementNode[] = [
    {
      id: "total-degree-credits",
      title: `Minimum ${spec.thresholds.totalDegreeCredits} Total Degree Credits`,
      category: "university",
      status: deriveStatus(earnedDegreeCredits, ipDegreeCredits, spec.thresholds.totalDegreeCredits),
      earnedCredits: earnedDegreeCredits,
      inProgressCredits: ipDegreeCredits,
      requiredCredits: spec.thresholds.totalDegreeCredits,
      remainingCredits: Math.max(0, spec.thresholds.totalDegreeCredits - earnedDegreeCredits - ipDegreeCredits),
      earnedCount: 0,
      inProgressCount: 0,
      requiredCount: null,
      remainingCount: 0,
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [],
      sourceUrl: spec.sourceUrl,
    },
    {
      id: "total-major-credits",
      title: `Minimum ${spec.thresholds.majorCredits} Program/Major Credits`,
      category: "university",
      status: deriveStatus(majorEarnedCr, majorIpCr, spec.thresholds.majorCredits),
      earnedCredits: majorEarnedCr,
      inProgressCredits: majorIpCr,
      requiredCredits: spec.thresholds.majorCredits,
      remainingCredits: remainingMajorCreditsNeeded,
      earnedCount: 0,
      inProgressCount: 0,
      requiredCount: null,
      remainingCount: 0,
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [],
      sourceUrl: spec.sourceUrl,
    },
    {
      id: "umn-residency-credits",
      title: "Minimum 30 UMN Twin Cities Campus Credits",
      category: "university",
      status: deriveStatus(umnEarned, umnIp, spec.thresholds.minUmnCredits),
      earnedCredits: umnEarned,
      inProgressCredits: umnIp,
      requiredCredits: spec.thresholds.minUmnCredits,
      remainingCredits: Math.max(0, spec.thresholds.minUmnCredits - umnEarned - umnIp),
      earnedCount: 0,
      inProgressCount: 0,
      requiredCount: null,
      remainingCount: 0,
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [],
      sourceUrl: spec.sourceUrl,
    },
    {
      id: "fye-node",
      title: genEdSpec.firstYearExperience.name,
      category: "university",
      status: fyeCourse
        ? deriveStatus(
            fyeCourse.status === "completed" ? fyeCourse.credits : 0,
            fyeCourse.status !== "completed" ? fyeCourse.credits : 0,
            1,
          )
        : options?.studentIsTransfer
          ? "complete"
          : "incomplete",
      earnedCredits: fyeCourse?.status === "completed" ? fyeCourse.credits : 0,
      inProgressCredits: fyeCourse && fyeCourse.status !== "completed" ? fyeCourse.credits : 0,
      requiredCredits: 1,
      remainingCredits: fyeCourse || options?.studentIsTransfer ? 0 : 1,
      earnedCount: fyeCourse ? 1 : 0,
      inProgressCount: 0,
      requiredCount: 1,
      remainingCount: fyeCourse || options?.studentIsTransfer ? 0 : 1,
      satisfiedBy: fyeCourse ? [toNodeItem(fyeCourse)] : [],
      eligibleOptions: genEdSpec.firstYearExperience.courses,
      notes: options?.studentIsTransfer ? ["Exempt for transfer admission."] : [],
      sourceUrl: genEdSpec.firstYearExperience.sourceUrl,
    },
  ];

  const categories: EvaluatedRequirementNode[] = [
    {
      id: "university-requirements",
      title: "University Credit, GPA & Residency Requirements",
      category: "university",
      status: uniCreditNodes.every((n) => n.status === "complete")
        ? "complete"
        : uniCreditNodes.every((n) => n.status === "complete" || n.status === "in_progress")
          ? "in_progress"
          : "partial",
      earnedCredits: earnedDegreeCredits,
      inProgressCredits: ipDegreeCredits,
      requiredCredits: spec.thresholds.totalDegreeCredits,
      remainingCredits: Math.max(0, spec.thresholds.totalDegreeCredits - earnedDegreeCredits - ipDegreeCredits),
      earnedCount: uniCreditNodes.filter((n) => n.status === "complete").length,
      inProgressCount: uniCreditNodes.filter((n) => n.status === "in_progress").length,
      requiredCount: uniCreditNodes.length,
      remainingCount: uniCreditNodes.filter((n) => n.status === "incomplete" || n.status === "partial").length,
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [],
      sourceUrl: spec.sourceUrl,
      children: uniCreditNodes,
    },
    {
      id: "lib-ed-writing",
      title: "Liberal Education & Writing Intensive Requirements",
      category: "liberal_education",
      status:
        hasFirstYearWriting &&
        hasUpperDivMajorWi &&
        remainingUpperDivWiCount === 0 &&
        remainingTotalWiCount === 0 &&
        missingLibEdAreas.length === 0
          ? institutionalWiCourses.every((c) => c.status === "completed") &&
            libEdChildren.every((c) => c.status === "complete")
            ? "complete"
            : "in_progress"
          : "partial",
      earnedCredits: 0,
      inProgressCredits: 0,
      requiredCredits: null,
      remainingCredits: 0,
      earnedCount: libEdChildren.filter((c) => c.status === "complete").length,
      inProgressCount: libEdChildren.filter((c) => c.status === "in_progress").length,
      requiredCount: libEdChildren.length + 2,
      remainingCount:
        missingLibEdAreas.length + (hasFirstYearWriting ? 0 : 1) + (hasUpperDivMajorWi ? 0 : 1),
      satisfiedBy: [],
      eligibleOptions: [],
      notes: [
        `Writing Intensive: ${totalWiCounted}/4 total (${upperDivWiCount}/2 upper-division).`,
      ],
      sourceUrl: genEdSpec.liberalEducation.sourceUrl,
      children: [
        {
          id: "first-year-writing",
          title: "First-Year Writing (WRIT 1301 or WRIT 1401)",
          category: "liberal_education",
          status: hasFirstYearWriting
            ? fywCourses.some((c) => c.status === "completed")
              ? "complete"
              : "in_progress"
            : "incomplete",
          earnedCredits: fywCourses.filter((c) => c.status === "completed").reduce((s, c) => s + c.credits, 0),
          inProgressCredits: fywCourses.filter((c) => c.status !== "completed").reduce((s, c) => s + c.credits, 0),
          requiredCredits: 4,
          remainingCredits: hasFirstYearWriting ? 0 : 4,
          earnedCount: hasFirstYearWriting ? 1 : 0,
          inProgressCount: 0,
          requiredCount: 1,
          remainingCount: hasFirstYearWriting ? 0 : 1,
          satisfiedBy: fywCourses.map(toNodeItem),
          eligibleOptions: genEdSpec.writingIntensive.firstYearWritingCourses,
          notes: [],
          sourceUrl: genEdSpec.writingIntensive.sourceUrl,
        },
        {
          id: "upper-div-major-wi",
          title: `Upper-Division Writing Intensive (${spec.name})`,
          category: "liberal_education",
          status: hasUpperDivMajorWi
            ? upperDivMajorWiCourses.some((c) => c.status === "completed") ||
              wiMajorResults.some((n) => n.status === "complete")
              ? "complete"
              : "in_progress"
            : "incomplete",
          earnedCredits: 0,
          inProgressCredits: 0,
          requiredCredits: null,
          remainingCredits: 0,
          earnedCount: hasUpperDivMajorWi ? 1 : 0,
          inProgressCount: 0,
          requiredCount: 1,
          remainingCount: hasUpperDivMajorWi ? 0 : 1,
          satisfiedBy:
            upperDivMajorWiCourses.length > 0
              ? upperDivMajorWiCourses.map(toNodeItem)
              : wiMajorResults.flatMap((n) => n.children?.flatMap((c) => c.satisfiedBy) ?? []),
          eligibleOptions: Array.from(wiMajorCodes).slice(0, 20),
          notes: [],
          sourceUrl: spec.sourceUrl,
        },
        ...libEdChildren,
      ],
    },
    ...admissionNodes,
    ...majorCoreNodes,
    ...electiveNodes,
  ];

  const allComplete =
    earnedDegreeCredits >= spec.thresholds.totalDegreeCredits &&
    majorEarnedCr >= spec.thresholds.majorCredits &&
    remainingMajorCreditsNeeded === 0 &&
    missingRequiredCourses.length === 0 &&
    remainingTechElectiveCreditsNeeded === 0 &&
    categories.every((c) => c.status === "complete");

  const allCoveredWithIp =
    earnedDegreeCredits + ipDegreeCredits >= spec.thresholds.totalDegreeCredits &&
    remainingMajorCreditsNeeded === 0 &&
    missingRequiredCourses.length === 0 &&
    remainingTechElectiveCreditsNeeded === 0 &&
    hasFirstYearWriting &&
    hasUpperDivMajorWi &&
    remainingTotalWiCount === 0 &&
    remainingUpperDivWiCount === 0 &&
    missingLibEdAreas.length === 0 &&
    categories.every((c) => c.status === "complete" || c.status === "in_progress");

  const overallStatus: EvalStatus = allComplete
    ? "complete"
    : allCoveredWithIp
      ? "in_progress"
      : earnedDegreeCredits + ipDegreeCredits > 0
        ? "partial"
        : "incomplete";

  return {
    programCode: spec.programCode,
    programName: `${spec.name} ${spec.degreeType}`,
    catalogYear: resolvedCatalogYear,
    sourceUrl: spec.sourceUrl,
    overallStatus,
    totalDegreeCredits: {
      earned: earnedDegreeCredits,
      inProgress: ipDegreeCredits,
      required: spec.thresholds.totalDegreeCredits,
      remaining: Math.max(0, spec.thresholds.totalDegreeCredits - earnedDegreeCredits - ipDegreeCredits),
    },
    majorCredits: {
      earned: majorEarnedCr,
      inProgress: majorIpCr,
      required: spec.thresholds.majorCredits,
      remaining: remainingMajorCreditsNeeded,
    },
    upperDivisionMajorCredits: {
      earned: upperDivMajorEarned,
      inProgress: upperDivMajorIp,
      required: spec.thresholds.minUpperDivisionMajorCredits,
      remaining: remainingUpperDivMajorCreditsNeeded,
    },
    umnCampusCredits: {
      earned: umnEarned,
      inProgress: umnIp,
      required: spec.thresholds.minUmnCredits,
      remaining: Math.max(0, spec.thresholds.minUmnCredits - umnEarned - umnIp),
    },
    sGradeCreditsUsed,
    maxSGradeCredits: spec.thresholds.maxSGradeCredits,
    categories,
    outstandingSummary: {
      missingRequiredCourses: Array.from(new Set(missingRequiredCourses)),
      missingAdmissionGroups: [],
      missingFoundationalGroups: [],
      missingFirstYearExperience: missingFye,
      missingFirstYearWriting: !hasFirstYearWriting,
      needsSeniorDesign: false,
      remainingLabCoursesNeeded: 0,
      honorsProjectActive: false,
      remainingCoreEeCreditsNeeded: 0,
      remainingTechElectiveCreditsNeeded,
      remainingAdditionalTechElectiveCap: 0,
      remainingBreadthAreasNeeded: 0,
      needsDepthCourse: false,
      breadthAreaCounts: {},
      remainingMajorCreditsNeeded,
      remainingTotalDegreeCreditsNeeded: Math.max(
        0,
        spec.thresholds.totalDegreeCredits - earnedDegreeCredits - ipDegreeCredits,
      ),
      remainingUpperDivMajorCreditsNeeded,
      missingUpperDivMajorWi: !hasUpperDivMajorWi,
      remainingUpperDivWiCount,
      remainingTotalWiCount,
      missingLibEdAreas,
    },
    ambiguousCourses,
    unappliedMajorElectives: {},
  };
}

export { DEFAULT_PROGRAM_CODE };
