import fs from "node:fs";
import path from "node:path";

const DEFAULT_CSV_DIR =
  "C:/Users/tarak/.gemini/antigravity/brain/347c82d0-d136-4ee0-a6c3-db7d8774783f/.user_uploaded";

const FILE_TO_LIB_ED_TAG: Record<string, string> = {
  // Original filenames
  "arts_humanities_courses.csv": "Arts/Humanities",
  "biological_sciences_courses.csv": "Biological Sciences",
  "civic_life_and_ethics_courses.csv": "Civic Life and Ethics",
  "global_perspectives_courses.csv": "Global Perspectives",
  "historical_perspectives_courses.csv": "Historical Perspectives",
  "literature_courses.csv": "Literature",
  "mathematical_thinking_courses.csv": "Mathematical Thinking",
  "physical_sciences_courses.csv": "Physical Sciences",
  "race_power_and_justice_in_the_united_states_courses.csv":
    "Race, Power, and Justice in the United States",
  "social_sciences_courses.csv": "Social Sciences",
  "technology_and_society_courses.csv": "Technology and Society",
  "the_environment_courses.csv": "The Environment",
  // Uploaded attachment paths
  "media_1796835192607_dcfb2769.csv": "Arts/Humanities",
  "media_1796835396360_460a7898.csv": "The Environment",
  "media_1796835396392_53ce9c73.csv": "Social Sciences",
  "media_1796835396395_17d47a6f.csv": "Technology and Society",
  "media_1796835396413_7bd3a54f.csv": "Physical Sciences",
  "media_1796835396413_b9492193.csv": "Mathematical Thinking",
  "media_1796835396415_758eccd3.csv": "Race, Power, and Justice in the United States",
  "media_1796835396423_ab557147.csv": "Literature",
  "media_1796835396423_d707267c.csv": "Biological Sciences",
  "media_1796835396435_ba15660b.csv": "Civic Life and Ethics",
  "media_1796835396449_3f179a7b.csv": "Historical Perspectives",
  "media_1796835396476_0342510c.csv": "Global Perspectives",
};

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let current = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(current);
      current = "";
    } else if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
      if (ch === "\r") i++;
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
    } else if (ch !== "\r") {
      current += ch;
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

function parseOfferings(label: string): string[] {
  const lower = label.toLowerCase();
  const terms: string[] = [];
  if (lower.includes("fall")) terms.push("Fall");
  if (lower.includes("spring") || /\bspr\b/.test(lower)) terms.push("Spring");
  if (lower.includes("summer")) terms.push("Summer");
  return terms;
}

const NON_DEPT_WORDS = new Set([
  "IN", "OR", "OF", "AND", "FOR", "TO", "BY", "AT", "ON", "AS", "IS", "BE",
  "FROM", "WITH", "INTO", "THE", "ANY", "ALL", "ONE", "TWO", "SIX", "BOTH",
  "MIN", "MAX", "GPA", "ONLY", "TAKE", "PASS", "PRE", "REQ", "SEM", "PER",
  "MAY", "NOT", "THAN", "MORE", "LESS", "EQUIV", "GRADE", "LEVEL", "UNITS",
]);

function splitTopLevel(str: string, regexSep: RegExp): string[] {
  const parts: string[] = [];
  let depth = 0;
  let lastIdx = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      const rest = str.slice(i);
      const m = rest.match(regexSep);
      if (m && m.index === 0) {
        parts.push(str.slice(lastIdx, i).trim());
        i += m[0].length - 1;
        lastIdx = i + 1;
      }
    }
  }
  parts.push(str.slice(lastIdx).trim());
  return parts.filter(Boolean);
}

function extractCodesFromFragment(fragment: string, defaultDept: string): string[] {
  const codes: string[] = [];
  let lastDept = defaultDept;
  const normalized = fragment.replace(/\b([A-Za-z]{2,5})-(\d{4}[A-Za-z]?)\b/g, "$1 $2");
  const tokens = normalized.match(/\b(?:[A-Za-z]{2,5}\s*)?\d{4}[A-Za-z]?\b/g) || [];
  for (const tok of tokens) {
    const full = tok.match(/^([A-Za-z]{2,5})\s*(\d{4}[A-Za-z]?)$/);
    if (full) {
      const candidateDept = full[1].toUpperCase();
      if (NON_DEPT_WORDS.has(candidateDept)) {
        if (lastDept) codes.push(`${lastDept} ${full[2].toUpperCase()}`);
      } else {
        lastDept = candidateDept;
        codes.push(`${lastDept} ${full[2].toUpperCase()}`);
      }
    } else if (/^\d{4}[A-Za-z]?$/.test(tok) && lastDept) {
      codes.push(`${lastDept} ${tok.toUpperCase()}`);
    }
  }
  return Array.from(new Set(codes));
}

function parsePrerequisitesAst(rawPrereq: string, ownDept: string) {
  if (!rawPrereq) return [];
  let text = rawPrereq
    .replace(/^.*?(?:enforced\s+)?(?:prereq(?:uisite)?s?|co-?requisite?s?)\s*:?\s*/i, "")
    .trim();
  if (!text || /^none\b/i.test(text)) return [];
  text = text
    .replace(
      /\b(?:or|;)\s*(?:graduate student(?:\s+standing)?|grad(?:uate)?\s+student|instr(?:uctor)?\s+(?:consent|permission|approval)|dept(?:artment)?\.?\s*(?:consent|permission|approval)|consent\s+of\s+instructor).*$/i,
      "",
    )
    .trim();

  const clauses = splitTopLevel(text, /^(?:;|,|\band\b|\&)/i);
  const ast: Array<{ anyOf: string[]; allowConcurrent: boolean }> = [];
  let inheritedDept = ownDept;

  for (const clause of clauses) {
    if (!clause || /placement\s+(?:test|exam|score)|through\s+the\s+lpe/i.test(clause)) continue;
    const allowConcurrent = /concurrent|coreq|co-req|current registration/i.test(clause);
    const clean = clause.replace(/\brecommended.*$/i, "").trim();
    const extracted = extractCodesFromFragment(clean, inheritedDept);
    if (extracted.length > 0) {
      inheritedDept = extracted[extracted.length - 1].split(" ")[0];
      ast.push({ anyOf: extracted, allowConcurrent });
    }
  }
  return ast;
}

interface StoredCourse {
  code: string;
  department: string;
  course_number: string;
  title: string;
  description: string;
  credits_min: number;
  credits_max: number;
  prerequisites_raw: string;
  prerequisites_ast: Array<{ anyOf: string[]; allowConcurrent?: boolean }>;
  typical_offerings: string[];
  typical_offerings_label: string;
  offering_confidence: string;
  is_writing_intensive: boolean;
  lib_ed_tags: string[];
  career_tags: string[];
  source: string;
  coursedog_url: string | null;
  last_verified_at: string;
  grade_stats: unknown;
}

function main() {
  const csvDir = path.resolve(process.argv[2] ?? DEFAULT_CSV_DIR);
  if (!fs.existsSync(csvDir)) {
    console.error(`CSV directory not found: ${csvDir}`);
    process.exit(1);
  }

  const eePath = path.resolve("src/data/umn-ee-courses.json");
  const extraPath = path.resolve("src/data/umn-cse-courses-extra.json");

  const eeCourses = JSON.parse(fs.readFileSync(eePath, "utf8")) as StoredCourse[];
  const extraCourses = JSON.parse(fs.readFileSync(extraPath, "utf8")) as StoredCourse[];

  const eeCodes = new Set(eeCourses.map((c) => c.code.toUpperCase()));
  const extraByCode = new Map<string, StoredCourse>(
    extraCourses.map((c) => [
      c.code.toUpperCase(),
      {
        ...c,
        lib_ed_tags: (c.lib_ed_tags ?? []).filter((t): t is string => typeof t === "string" && Boolean(t)),
      },
    ]),
  );

  const csvFiles = fs
    .readdirSync(csvDir)
    .filter((f) => f.endsWith(".csv") && FILE_TO_LIB_ED_TAG[f]);

  if (csvFiles.length === 0) {
    console.error("No matching CLE LibEd CSV files found in directory.");
    process.exit(1);
  }

  let addedCount = 0;
  let updatedTagCount = 0;
  const nowIso = new Date().toISOString();

  for (const file of csvFiles.sort()) {
    const libEdTag = FILE_TO_LIB_ED_TAG[file];
    const rows = parseCsvRows(fs.readFileSync(path.join(csvDir, file), "utf8"));
    for (const cols of rows.slice(1)) {
      if (cols.length < 13) continue;
      const subject = cols[0].trim().toUpperCase();
      const number = cols[1].trim().toUpperCase();
      if (!subject || !number) continue;
      const code = `${subject} ${number}`.replace(/\s+/g, " ");
      if (eeCodes.has(code)) continue;

      const existing = extraByCode.get(code);
      if (existing) {
        if (!existing.lib_ed_tags.some((t) => t.toLowerCase() === libEdTag.toLowerCase())) {
          existing.lib_ed_tags = [...existing.lib_ed_tags, libEdTag];
          updatedTagCount++;
        }
        continue;
      }

      const title = cols[2].trim() || code;
      const rawDesc = cols[4].trim();
      const prereqMatch = rawDesc.match(
        /(?:^|\n)\s*(?:prereq(?:uisite)?s?|pre-?req(?:uisite)?s?)\s*:?\s*([^\n]+)/im,
      );
      const prerequisitesRaw = prereqMatch ? prereqMatch[1].trim() : "";
      const cleanDescription =
        rawDesc
          .replace(/(?:^|\n)\s*(?:prereq(?:uisite)?s?|pre-?req(?:uisite)?s?)\s*:?.*$/im, "")
          .trim() || `${title} (${code}) in UMN Twin Cities CLE catalog.`;

      const cMinParsed = Number(cols[5]);
      const cMaxParsed = Number(cols[6]);
      const creditsMin = Number.isFinite(cMinParsed) && cMinParsed > 0 ? cMinParsed : 3;
      const creditsMax =
        Number.isFinite(cMaxParsed) && cMaxParsed >= creditsMin ? cMaxParsed : creditsMin;

      const typicalLabel = cols[12].trim() || "Periodic Fall & Spring";
      const typicalOfferings = parseOfferings(typicalLabel);
      const isWi = number.endsWith("W") || number.endsWith("V");

      extraByCode.set(code, {
        code,
        department: subject,
        course_number: number,
        title,
        description: cleanDescription,
        credits_min: creditsMin,
        credits_max: creditsMax,
        prerequisites_raw: prerequisitesRaw,
        prerequisites_ast: parsePrerequisitesAst(prerequisitesRaw, subject),
        typical_offerings:
          typicalOfferings.length > 0 ? typicalOfferings : ["Fall", "Spring"],
        typical_offerings_label: typicalLabel,
        offering_confidence: "verified_catalog",
        is_writing_intensive: isWi,
        lib_ed_tags: [libEdTag],
        career_tags: [],
        source: "UMN Twin Cities CLE LibEd Catalog",
        coursedog_url: null,
        last_verified_at: nowIso,
        grade_stats: null,
      });
      addedCount++;
    }
  }

  const mergedExtra = Array.from(extraByCode.values()).sort((a, b) =>
    a.code.localeCompare(b.code),
  );
  fs.writeFileSync(extraPath, JSON.stringify(mergedExtra, null, 2) + "\n", "utf8");
  console.log(
    `Processed ${csvFiles.length} CLE CSVs: added ${addedCount} new courses, tagged ${updatedTagCount} existing courses. Total extra catalog courses: ${mergedExtra.length}.`,
  );
}

main();
