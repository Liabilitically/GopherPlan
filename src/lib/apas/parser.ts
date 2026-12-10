import { normalizeCourseCode } from "@/lib/catalog";
import { redactApasText } from "@/lib/apas/redactor";
import {
  ParsedApasAuditSchema,
  type ParsedApasAudit,
  type ParsedCourseRecord,
  type ParsedRequirementNode,
  type ParserWarning,
} from "@/lib/apas/schema";
import type { ExtractedPdfPage } from "@/lib/apas/pdf-extractor";

const FAILING_OR_NON_EARNED_GRADES = new Set(["F", "N", "W", "I", "NR", "NP", "NC", "DR", "X"]);
const IN_PROGRESS_TOKENS = new Set(["IP", "FT", "PL", "PR", "INP"]);

export function normalizeApasTerm(rawTerm: string): string {
  const compact = rawTerm.trim().toUpperCase().replace(/\s+/g, "");
  const m = compact.match(
    /^(SP|SPR|SPRING|FA|FALL|SU|SUM|SUMMER|SI|SII|SM|SS|WI|WIN|WINTER|F|S|M|W)(\d{2,4})$/,
  );
  if (!m) return rawTerm.trim();

  const prefix = m[1];
  const yrRaw = m[2];
  const year = yrRaw.length === 2 ? `20${yrRaw}` : yrRaw;

  if (prefix === "SP" || prefix === "SPR" || prefix === "SPRING") return `Spring ${year}`;
  if (prefix === "F" || prefix === "FA" || prefix === "FALL") return `Fall ${year}`;
  if (
    prefix === "SI" ||
    prefix === "SII" ||
    prefix === "SM" ||
    prefix === "SS" ||
    prefix === "SU" ||
    prefix === "SUM" ||
    prefix === "SUMMER" ||
    prefix === "S" ||
    prefix === "M"
  ) {
    return `Summer ${year}`;
  }
  if (prefix === "W" || prefix === "WI" || prefix === "WIN" || prefix === "WINTER") {
    return `Spring ${year}`;
  }
  return `${prefix} ${year}`;
}

/**
 * Expands UMN uAchieve shorthand course lists like:
 * "1EE 4111,4163,4235, 1CSCI 4203,5204" -> ["EE 4111", "EE 4163", "EE 4235", "CSCI 4203", "CSCI 5204"]
 */
export function expandUachieveCourseList(rawText: string): string[] {
  const results: string[] = [];
  let currentDept = "";

  const tokens = rawText
    .replace(/\bor\b/gi, ",")
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const tok of tokens) {
    if (/^(?:CSE|CO-OP|BUS\/LAW\/ENT|OTHER|COURSES|SELECT|FROM:|NOT)$/i.test(tok)) {
      continue;
    }
    const fullMatch = tok.match(/^1?([A-Z]{2,5})\s*(\d{4}[A-Z]*|\d\*{3})$/i);
    if (fullMatch) {
      currentDept = fullMatch[1].toUpperCase();
      results.push(`${currentDept} ${fullMatch[2].toUpperCase()}`);
      continue;
    }
    const bareDeptMatch = tok.match(/^1?([A-Z]{2,5})$/i);
    if (bareDeptMatch && /^[A-Z]+$/i.test(bareDeptMatch[1])) {
      currentDept = bareDeptMatch[1].toUpperCase();
      continue;
    }
    const numMatch = tok.match(/^(\d{4}[A-Z]*|\d\*{3})$/i);
    if (numMatch && currentDept) {
      results.push(`${currentDept} ${numMatch[1].toUpperCase()}`);
    }
  }

  return Array.from(new Set(results));
}

const TOP_SECTION_HEADINGS = new Set([
  "University Credit and GPA Requirements",
  "Liberal Education Requirements",
  "Electrical Engineering BEE - Major Requirements",
  "Degree Progress Summary",
  "Other Resources",
]);

const courseCodeToken = "1?[A-Z]{2,5}\\s*[0-9][0-9A-Z*]{2,5}";

const SUB_REQUIREMENT_HEADINGS = [
  "Minimum Degree Credits",
  "University of Minnesota GPA",
  "University of Minnesota S Grade Credit Limit",
  "Credits Completed through U of M",
  "CSE Technical Grade Point Average",
  "First-Year Writing",
  "Writing Intensive",
  "Transfer Courses That Do Not Count as Writing Intensive",
  "Upper-Division Writing Intensive within the Major",
  "Diversified Core - Biological & Physical Sciences",
  "Diversified Core - Historical Perspectives & Social Sciences",
  "Diversified Core - Arts/Humanities & Literature",
  "Diversified Core - Mathematical Thinking",
  "Biological Sciences",
  "Biological Sciences with lab or field experience",
  "Physical Sciences",
  "Physical Sciences with lab or field experience",
  "Historical Perspectives",
  "Social Sciences",
  "Arts/Humanities",
  "Literature",
  "Mathematical Thinking",
  "Designated Themes",
  "Race, Power, and Justice in the United States",
  "Race, Power & Justice in the United States",
  "Diversity and Soc Justice US",
  "The Environment",
  "Environment",
  "Global Perspectives",
  "International Perspectives",
  "Technology and Society",
  "Technology & Society",
  "Civic Life and Ethics",
  "Civic Life & Ethics",
  "Citizenship/Public Ethics",
  "Citizenship/Publ Ethics",
  "Minimum Major Credits and Major GPA",
  "Upper-Division Credits in the Major",
  "First-Year Experience",
  "Admission Requirements",
  "Multivariable Calculus",
  "Physics III or Chemistry II",
  "Required EE Courses",
  "Electrical Engineering Technical Elective Program",
  "4xxx/5xxx-level EE coursework",
  "Electrical Engineering Breadth and Depth Requirements",
  "Degree-Applicable Credits",
  "Elective Credits",
  "Non-applicable Credits",
];

function isInformationalNonRequirementSection(label: string): boolean {
  return /do(?:es)?\s+not\s+count|non-applicable\s+credits|other\s+resources|degree\s+progress\s+summary/i.test(
    label,
  );
}

function isBoilerplateFooterOrHeader(line: string): boolean {
  if (/^\d+\/\d+$/.test(line)) return true;
  if (/^https?:\/\/umn\.uachieve\.com/i.test(line)) return true;
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4},\s+\d{1,2}:\d{2}\s*(?:AM|PM)/i.test(line)) return true;
  if (/^My Audit - Audit Results Tab$/i.test(line)) return true;
  if (/^(?:Open All Sections|Close All Sections|Term Course Credit Grade Title)$/i.test(line)) return true;
  return false;
}

export function parseApasPages(pages: ExtractedPdfPage[]): ParsedApasAudit {
  const fullTextRaw = pages.map((p) => p.text).join("\n");
  const { redactedText } = redactApasText(fullTextRaw);
  const warnings: ParserWarning[] = [];

  const totalChars = pages.reduce((acc, p) => acc + p.charCount, 0);
  const avgChars = pages.length > 0 ? totalChars / pages.length : 0;
  const isScannedOrUnreadable =
    pages.length === 0 || totalChars < 100 || avgChars < 35;

  if (isScannedOrUnreadable) {
    warnings.push({
      code: "UNREADABLE_OR_SCANNED_PDF",
      severity: "error",
      message:
        "This PDF appears to be scanned or contains too little extractable text. Export a printer-friendly text PDF from MyU APAS instead of a screenshot/scan.",
    });
  }

  // Metadata extraction (from redacted text so PII is never retained)
  let studentProgram: string | null = null;
  let programCode: string | null = null;
  let college: string | null = null;
  let catalogYear: string | null = null;
  let expectedGradTerm: string | null = null;
  let preparedOn: string | null = null;
  let lastEnrollment: string | null = null;

  const progMatch = redactedText.match(
    /(Electrical Engineering\s+B\.?E\.?E\.?|Computer Engineering\s+B\.?Comp\.?E\.?|[A-Z][A-Za-z\s&]+B\.?[A-Z]\.?[A-Z]?\.?)/i,
  );
  if (progMatch) {
    studentProgram = progMatch[1].replace(/\bBEE\b/i, "B.E.E.").trim();
  }

  const metaRowMatch = redactedText.match(
    /(\d{2}\/\d{2}\/\d{4}\s+\d{1,2}:\d{2}\s*(?:AM|PM))\s+(\d{7,12})\s+((?:Fall|Spring|Summer)\s+\d{4})\s+(?:\[REDACTED_ID\]|\d+)\s+((?:Spr|Spring|Fall|Sum|Summer)\s+\d{4})/i,
  );
  if (metaRowMatch) {
    preparedOn = metaRowMatch[1].trim();
    programCode = metaRowMatch[2].trim();
    catalogYear = metaRowMatch[3].trim();
    expectedGradTerm = normalizeApasTerm(metaRowMatch[4].trim());
  } else {
    const catMatch = redactedText.match(
      /Catalog Year:?\s+((?:Fall|Spring|Summer|FA|SP|SU|SI|F|S)\s*\d{2,4})/i,
    );
    if (catMatch) catalogYear = normalizeApasTerm(catMatch[1]);
    const gradMatch = redactedText.match(
      /Expected Grad Term:?\s+((?:Spr|Spring|Fall|Sum|Summer|FA|SP|SU|SI|F|S)\s*\d{2,4})/i,
    );
    if (gradMatch) expectedGradTerm = normalizeApasTerm(gradMatch[1]);
    const codeMatch = redactedText.match(/Program Code:?\s+(\d{6,12})/i);
    if (codeMatch) programCode = codeMatch[1];
  }

  const enrollMatch = redactedText.match(/LAST ENROLLMENT:\s*(.+)$/im);
  if (enrollMatch) lastEnrollment = enrollMatch[1].trim();

  const collegeMatch = redactedText.match(/LAST COLLEGE:\s*(.+)$/im);
  if (collegeMatch) college = collegeMatch[1].trim();

  // Credit & GPA summary extraction
  let reportedEarnedCredits: number | null = null;
  let reportedInProgressCredits: number | null = null;
  let totalCreditsRequired = 124;
  let overallGpa: number | null = null;
  let technicalGpa: number | null = null;
  let majorGpa: number | null = null;
  let majorCreditsUsed: number | null = null;
  let majorCreditsInProgress: number | null = null;
  let majorCreditsNeeded: number | null = null;

  const minDegMatch = redactedText.match(
    /Minimum Degree Credits[\s\S]{0,240}?Earned:\s*([\d.]+)\s*credits[\s\S]{0,120}?In progress:\s*([\d.]+)\s*credits/i,
  );
  if (minDegMatch) {
    reportedEarnedCredits = Number(minDegMatch[1]);
    reportedInProgressCredits = Number(minDegMatch[2]);
  }
  const reqCredMatch = redactedText.match(/You must complete at least\s+(\d+(?:\.\d+)?)\s+credits/i);
  if (reqCredMatch) {
    totalCreditsRequired = Number(reqCredMatch[1]);
  }

  const umnGpaMatch = redactedText.match(
    /University of Minnesota GPA[\s\S]{0,160}?Earned:\s*([\d.]+)\s*GPA/i,
  );
  if (umnGpaMatch) overallGpa = Number(umnGpaMatch[1]);

  const techGpaMatch = redactedText.match(
    /CSE Technical Grade Point Average[\s\S]{0,200}?Earned:\s*[\d.]+\s*credits\s+([\d.]+)\s*GPA/i,
  );
  if (techGpaMatch) technicalGpa = Number(techGpaMatch[1]);

  const majorCreditsMatch = redactedText.match(
    /You need at least\s+(\d+(?:\.\d+)?)\s+credits in this major[\s\S]{0,200}?([\d.]+)\s*credits used\s+([\d.]+)\s*GPA[\s\S]{0,120}?In prog:\s*([\d.]+)\s*credits[\s\S]{0,120}?Needs:\s*([\d.]+)\s*credits/i,
  );
  if (majorCreditsMatch) {
    majorCreditsUsed = Number(majorCreditsMatch[2]);
    majorGpa = Number(majorCreditsMatch[3]);
    majorCreditsInProgress = Number(majorCreditsMatch[4]);
    majorCreditsNeeded = Number(majorCreditsMatch[5]);
  }

  // Course & requirement line-by-line scan across all pages
  const courseMap = new Map<string, ParsedCourseRecord>();
  const requirementGroups: ParsedRequirementNode[] = [];
  let currentTopSection: string | null = null;
  let currentSubSection: string | null = null;
  let currentNode: ParsedRequirementNode | null = null;
  let lastCourseKey: string | null = null;
  let captureListMode: "select_from" | "not_from" | null = null;

  const ensureNode = (title: string, parent: string | null, page: number): ParsedRequirementNode => {
    const existing = requirementGroups.find(
      (n) => n.title === title && n.parent_section === parent,
    );
    if (existing) {
      return existing;
    }
    const node: ParsedRequirementNode = {
      id: `req-${requirementGroups.length + 1}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}`,
      title,
      parent_section: parent,
      status: "unknown",
      courses_applied: [],
      select_from: [],
      not_from: [],
      source_page: page,
      notes: null,
    };
    requirementGroups.push(node);
    return node;
  };

  const courseRowRegex = new RegExp(
    `^(SP|SPR|SPRING|FA|FALL|SU|SUM|SUMMER|SI|SII|SM|SS|WI|WIN|WINTER|F|S|M|W)\\s*(\\d{2}|\\d{4})\\s+(${courseCodeToken})\\s+(\\d+(?:\\.\\d+)?)\\s+([A-Z0-9+\\-\\/>]+)(?:\\s+(IP|FT|PL|PR|INP))?\\s+(.+)$`,
    "i",
  );

  for (const page of pages) {
    const { redactedText: pageRedacted } = redactApasText(page.text);
    const lines = pageRedacted.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      if (isBoilerplateFooterOrHeader(line)) {
        captureListMode = null;
        continue;
      }

      // Detect Top-level section headings
      const matchedTop = Array.from(TOP_SECTION_HEADINGS).find(
        (h) => line.toLowerCase() === h.toLowerCase(),
      );
      if (matchedTop) {
        currentTopSection = matchedTop;
        currentSubSection = null;
        currentNode = null;
        captureListMode = null;
        lastCourseKey = null;
        continue;
      }

      // Detect Sub-requirement headings (exact or wrapped across two lines)
      const joinedNext = idx + 1 < lines.length ? `${line} ${lines[idx + 1]}` : line;
      const lineLower = line.toLowerCase();
      const joinedLower = joinedNext.toLowerCase();
      const matchedSub =
        SUB_REQUIREMENT_HEADINGS.find((h) => lineLower === h.toLowerCase()) ??
        SUB_REQUIREMENT_HEADINGS.find((h) => joinedLower === h.toLowerCase());

      if (matchedSub) {
        currentSubSection = matchedSub;
        currentNode = ensureNode(matchedSub, currentTopSection, page.pageNumber);
        captureListMode = null;
        lastCourseKey = null;
        continue;
      }

      // Numbered sub-items: either same-line ("4) Technology and Society") or "4)" followed on next line
      const sameLineNumMatch = line.match(/^\d+\)\s+(.+)$/);
      if (sameLineNumMatch) {
        const candidateTitle = sameLineNumMatch[1].trim();
        if (
          candidateTitle &&
          !courseRowRegex.test(candidateTitle) &&
          !/^(Earned|In prog|Needs|Select|Not from|Term Course)/i.test(candidateTitle)
        ) {
          currentNode = ensureNode(
            candidateTitle.slice(0, 120),
            currentSubSection ?? currentTopSection,
            page.pageNumber,
          );
          captureListMode = null;
          continue;
        }
      }

      if (/^\d+\)$/.test(line) && idx + 1 < lines.length) {
        const nextLine = lines[idx + 1];
        if (!courseRowRegex.test(nextLine) && !/^(Earned|In prog|Needs|Select|Not)/i.test(nextLine)) {
          const title = nextLine.slice(0, 120);
          currentNode = ensureNode(title, currentSubSection ?? currentTopSection, page.pageNumber);
          captureListMode = null;
          continue;
        }
      }

      // Parse requirement summary metrics onto currentNode
      if (currentNode) {
        const earnedCr = line.match(/^Earned:\s*([\d.]+)\s*credits/i);
        if (earnedCr) {
          currentNode.earned_credits = Number(earnedCr[1]);
        }
        const ipCr = line.match(/^In prog(?:ress)?:\s*([\d.]+)\s*credits/i);
        if (ipCr) {
          currentNode.in_progress_credits = Number(ipCr[1]);
        }
        const needCr = line.match(/^Needs:\s*([\d.]+)\s*credits/i);
        if (needCr) {
          currentNode.needed_credits = Number(needCr[1]);
          currentNode.status = "incomplete";
        }
        const earnedCrs = line.match(/^Earned:\s*(\d+)\s*courses?/i);
        if (earnedCrs) currentNode.earned_courses = Number(earnedCrs[1]);
        const ipCrs = line.match(/^In prog(?:ress)?:\s*(\d+)\s*courses?/i);
        if (ipCrs) currentNode.in_progress_courses = Number(ipCrs[1]);
        const needCrs = line.match(/^Needs:\s*(\d+)\s*courses?/i);
        if (needCrs) {
          currentNode.needed_courses = Number(needCrs[1]);
          currentNode.status = "incomplete";
        }
      }

      // Select from: / Not from: handling (NEVER parse these as taken courses!)
      const selectMatch = line.match(/^Select from:\s*(.+)$/i);
      if (selectMatch) {
        captureListMode = "select_from";
        const expanded = expandUachieveCourseList(selectMatch[1]);
        if (currentNode) {
          currentNode.select_from = Array.from(new Set([...currentNode.select_from, ...expanded]));
          if (currentNode.courses_applied.length === 0 && currentNode.status === "unknown") {
            currentNode.status = "incomplete";
          }
        }
        continue;
      }

      const notFromMatch = line.match(/^Not from:\s*(.+)$/i);
      if (notFromMatch) {
        captureListMode = "not_from";
        const expanded = expandUachieveCourseList(notFromMatch[1]);
        if (currentNode) {
          currentNode.not_from = Array.from(new Set([...currentNode.not_from, ...expanded]));
        }
        continue;
      }

      // Continuation of Select from / Not from across line wraps
      if (
        captureListMode &&
        /^(?:CSE CO-OP|BUS\/LAW\/ENT|OTHER COURSES|1?[A-Z]{2,5}\s*\d|\d{4})/.test(line) &&
        !courseRowRegex.test(line)
      ) {
        const expanded = expandUachieveCourseList(line);
        if (currentNode && expanded.length > 0) {
          if (captureListMode === "select_from") {
            currentNode.select_from = Array.from(new Set([...currentNode.select_from, ...expanded]));
          } else {
            currentNode.not_from = Array.from(new Set([...currentNode.not_from, ...expanded]));
          }
        }
        continue;
      } else {
        captureListMode = null;
      }

      // AP EXAM / Transfer metadata continuation line for the preceding course row
      if (lastCourseKey && /^(?:AP EXAM:|IB EXAM:|TRANSFER(?:\s+CREDIT|\s+FROM)?:)/i.test(line)) {
        const rec = courseMap.get(lastCourseKey);
        if (rec) {
          if (/^AP EXAM:/i.test(line)) {
            rec.credit_source = "ap_exam";
          } else if (rec.credit_source === "institutional") {
            rec.credit_source = "transfer";
          }
          if (!rec.supporting_text.includes(line)) {
            rec.supporting_text = `${rec.supporting_text} | ${line}`;
          }
        }
        continue;
      }

      // Course table row matching
      const rowMatch = line.match(courseRowRegex);
      if (rowMatch) {
        const [, termPrefix, termYr, rawCode, rawCredits, rawGradeOrBasis, statusTok, rawTitle] =
          rowMatch;
        const normTerm = normalizeApasTerm(`${termPrefix}${termYr}`);
        const normCode = normalizeCourseCode(rawCode);
        const credits = Number(rawCredits);
        const gradeUpper = rawGradeOrBasis.replace(/^>/, "").toUpperCase();
        const statusUpper = statusTok?.toUpperCase() ?? "";

        const isInProgress =
          IN_PROGRESS_TOKENS.has(statusUpper) || IN_PROGRESS_TOKENS.has(gradeUpper);

        let status: ParsedCourseRecord["status"] = "completed";
        let grade: string | null = gradeUpper;
        let gradingBasis: string | null = null;
        let isAmbiguous = false;
        let ambiguityReason: string | null = null;

        if (isInProgress) {
          status = statusUpper === "PL" ? "planned" : "in_progress";
          gradingBasis = IN_PROGRESS_TOKENS.has(gradeUpper) ? null : gradeUpper;
          grade = null;
        } else if (FAILING_OR_NON_EARNED_GRADES.has(gradeUpper)) {
          status = "needs_review";
          isAmbiguous = true;
          ambiguityReason = `Course has non-passing or withdrawn grade (${gradeUpper}) and does not count toward degree credit.`;
        }

        let creditSource: ParsedCourseRecord["credit_source"] = "institutional";
        if (/^T[0-9A-Z]*$/i.test(gradeUpper) || gradeUpper === "TR") {
          creditSource = /^T[1-5]$/.test(gradeUpper) ? "ap_exam" : "transfer";
        }

        const sectionLabel =
          currentNode && currentSubSection && currentNode.title !== currentSubSection
            ? `${currentSubSection} — ${currentNode.title}`
            : currentNode?.title ?? currentSubSection ?? currentTopSection ?? "Degree Audit";

        if (currentNode && !currentNode.courses_applied.includes(normCode)) {
          currentNode.courses_applied.push(normCode);
          if (currentNode.status === "unknown") {
            currentNode.status = isInProgress ? "in_progress" : "complete";
          }
        }

        const key = `${normTerm}::${normCode}`;
        lastCourseKey = key;

        const keepReqLabel = !isInformationalNonRequirementSection(sectionLabel);

        const existing = courseMap.get(key);
        if (existing) {
          if (keepReqLabel && !existing.applied_requirements.includes(sectionLabel)) {
            existing.applied_requirements.push(sectionLabel);
          }
        } else {
          courseMap.set(key, {
            course_code: normCode,
            raw_course_code: rawCode.trim(),
            title: rawTitle.trim(),
            credits,
            grade,
            grading_basis: gradingBasis,
            term: normTerm,
            raw_term: `${termPrefix}${termYr}`.trim(),
            status,
            credit_source: creditSource,
            applied_requirements: keepReqLabel ? [sectionLabel] : [],
            source_page: page.pageNumber,
            supporting_text: line,
            is_ambiguous: isAmbiguous,
            ambiguity_reason: ambiguityReason,
          });
        }
      }
    }
  }

  // Finalize requirement status flags
  for (const node of requirementGroups) {
    if ((node.needed_credits ?? 0) > 0 || (node.needed_courses ?? 0) > 0) {
      node.status = "incomplete";
    } else if (
      node.courses_applied.length > 0 &&
      (node.in_progress_credits ?? 0) > 0 &&
      node.status === "unknown"
    ) {
      node.status = "in_progress";
    } else if (node.courses_applied.length > 0 && node.status === "unknown") {
      node.status = "complete";
    }
  }

  const allCourses = Array.from(courseMap.values());
  const completedCourses = allCourses.filter((c) => c.status === "completed");
  const inProgressCourses = allCourses.filter(
    (c) => c.status === "in_progress" || c.status === "planned",
  );
  const flaggedCourses = allCourses.filter((c) => c.status === "needs_review" || c.is_ambiguous);

  const computedCompletedCredits = Number(
    completedCourses.reduce((sum, c) => sum + c.credits, 0).toFixed(2),
  );
  const computedInProgressCredits = Number(
    inProgressCourses.reduce((sum, c) => sum + c.credits, 0).toFixed(2),
  );

  const completedMatch =
    reportedEarnedCredits === null ||
    Math.abs(computedCompletedCredits - reportedEarnedCredits) < 0.01;
  const ipMatch =
    reportedInProgressCredits === null ||
    Math.abs(computedInProgressCredits - reportedInProgressCredits) < 0.01;
  const creditsMatch = completedMatch && ipMatch;

  if (!completedMatch) {
    warnings.push({
      code: "COMPLETED_CREDITS_MISMATCH",
      severity: "warning",
      message: `APAS summary reports ${reportedEarnedCredits?.toFixed(2)} earned credits, while unique parsed completed courses sum to ${computedCompletedCredits.toFixed(2)} credits. Review My Courses for missing or duplicate entries.`,
    });
  }
  if (!ipMatch) {
    warnings.push({
      code: "IN_PROGRESS_CREDITS_MISMATCH",
      severity: "warning",
      message: `APAS summary reports ${reportedInProgressCredits?.toFixed(2)} in-progress credits, while parsed in-progress/planned courses sum to ${computedInProgressCredits.toFixed(2)} credits.`,
    });
  }
  if (!isScannedOrUnreadable && allCourses.length === 0) {
    warnings.push({
      code: "NO_COURSES_DETECTED",
      severity: "error",
      message:
        "No course rows matched the uAchieve audit format. Verify this is an expanded APAS audit ('Open All Sections' before printing).",
    });
  }

  const incompleteRequirements = requirementGroups.filter(
    (r) =>
      r.status === "incomplete" ||
      (r.needed_credits ?? 0) > 0 ||
      (r.needed_courses ?? 0) > 0 ||
      (r.select_from.length > 0 && r.courses_applied.length === 0),
  );

  return ParsedApasAuditSchema.parse({
    student_program: studentProgram,
    program_code: programCode,
    college,
    catalog_year: catalogYear,
    expected_grad_term: expectedGradTerm,
    prepared_on: preparedOn,
    last_enrollment: lastEnrollment,
    page_count: pages.length,
    total_credits_completed: computedCompletedCredits,
    total_credits_in_progress: computedInProgressCredits,
    total_credits_required: totalCreditsRequired,
    major_credits_used: majorCreditsUsed,
    major_credits_in_progress: majorCreditsInProgress,
    major_credits_needed: majorCreditsNeeded,
    overall_gpa: overallGpa,
    technical_gpa: technicalGpa,
    major_gpa: majorGpa,
    completed_courses: completedCourses,
    in_progress_courses: inProgressCourses,
    flagged_courses: flaggedCourses,
    requirement_groups: requirementGroups,
    incomplete_requirements: incompleteRequirements,
    warnings,
    consistency: {
      computed_completed_credits: computedCompletedCredits,
      reported_completed_credits: reportedEarnedCredits,
      computed_in_progress_credits: computedInProgressCredits,
      reported_in_progress_credits: reportedInProgressCredits,
      credits_match: creditsMatch,
      is_scanned_or_unreadable: isScannedOrUnreadable,
    },
  });
}
