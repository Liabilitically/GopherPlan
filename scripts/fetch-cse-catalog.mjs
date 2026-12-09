#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const HEADERS = {
  Origin: "https://umtc.catalog.prod.coursedog.com",
  Referer: "https://umtc.catalog.prod.coursedog.com/",
  "x-requested-with": "catalog",
  "Content-Type": "application/json",
};

const CATALOG_ID = "yWmjD50LISrPzjx4gdke";

const CSE_PROGRAM_META = [
  {
    code: "000821107",
    shortName: "Aerospace Engineering & Mechanics",
    degreeType: "B.A.E.M.",
    subplanGroups: [],
  },
  {
    code: "011624207",
    shortName: "Astrophysics",
    degreeType: "B.S.Astrop.",
    defaultSubplanGroup: "Astrophysics (no specialization)",
    subplanGroups: ["Astrophysics (no specialization)", "Secondary Education"],
  },
  {
    code: "013428907",
    shortName: "Biomedical Engineering",
    degreeType: "B.Bm.E.",
    defaultSubplanGroup: "Bioelectricity/Bioinstrumentation",
    subplanGroups: [
      "Bioelectricity/Bioinstrumentation",
      "Biomaterials",
      "Biomechanics",
      "Biomedical Transport Processes",
      "Cell and Molecular Bioengineering",
      "Cell and Tissue Engineering",
      "Digital Health",
      "Medical Device Design",
      "Neural Engineering",
    ],
  },
  {
    code: "216629107",
    shortName: "Bioproducts & Biosystems Engineering",
    degreeType: "B.B.B.E.",
    defaultSubplanGroup: "Environmental and Ecological Engineering",
    subplanGroups: [
      "Environmental and Ecological Engineering",
      "Bioproducts Engineering",
      "Food Engineering",
    ],
  },
  {
    code: "016021407",
    shortName: "Chemical Engineering",
    degreeType: "B.Ch.E.",
    subplanGroups: [],
  },
  {
    code: "016827007",
    shortName: "Chemistry",
    degreeType: "B.S.Chem.",
    subplanGroups: [],
  },
  {
    code: "018021607",
    shortName: "Civil Engineering",
    degreeType: "B.C.E.",
    subplanGroups: [],
  },
  {
    code: "018326107",
    shortName: "Computer Engineering",
    degreeType: "B.Comp.E.",
    subplanGroups: [],
  },
  {
    code: "019627107",
    shortName: "Computer Science",
    degreeType: "B.S. Comp.Sc.",
    subplanGroups: [],
  },
  {
    code: "231329907",
    shortName: "Data Science",
    degreeType: "B.S.D.S.",
    subplanGroups: [],
  },
  {
    code: "224429307",
    shortName: "Earth Sciences",
    degreeType: "B.S. Earth Sciences",
    subplanGroups: [],
  },
  {
    code: "101929707",
    shortName: "Environmental Engineering",
    degreeType: "B.Env.E.",
    subplanGroups: [],
  },
  {
    code: "02652A107",
    shortName: "Environmental Geosciences",
    degreeType: "B.S.E.G.",
    subplanGroups: [],
  },
  {
    code: "035221807",
    shortName: "Geoengineering",
    degreeType: "B.GeoE.",
    subplanGroups: [],
  },
  {
    code: "214929607",
    shortName: "Industrial & Systems Engineering",
    degreeType: "B.I.Sy.E.",
    subplanGroups: [],
  },
  {
    code: "052125507",
    shortName: "Materials Science & Engineering",
    degreeType: "B.Mat.S.E.",
    subplanGroups: [],
  },
  {
    code: "052027207",
    shortName: "Mathematics",
    degreeType: "B.S.Math.",
    defaultSubplanGroup: "Mathematics (No Sub-Plan)",
    subplanGroups: [
      "Mathematics (No Sub-Plan)",
      "Financial and Actuarial Mathematics",
      "Computer Applications",
      "Mathematics Education",
      "Mathematics of Data Science",
      "Mathematical Biology: Genomics",
      "Mathematical Biology: Physiology",
    ],
  },
  {
    code: "052822207",
    shortName: "Mechanical Engineering",
    degreeType: "B.M.E.",
    subplanGroups: [],
  },
  {
    code: "067627307",
    shortName: "Physics",
    degreeType: "B.S. Phys.",
    defaultSubplanGroup: "Professional",
    subplanGroups: [
      "Professional",
      "Biological",
      "Computational",
      "Engineering",
      "Secondary Education",
    ],
  },
];

const RELEVANT_SUBJECTS = [
  "AEM",
  "AST",
  "BBE",
  "BIOC",
  "BIOL",
  "BMEN",
  "CEGE",
  "CHEM",
  "CHEN",
  "CSCI",
  "CSE",
  "DSCI",
  "EE",
  "ESCI",
  "FNRM",
  "FW",
  "GCC",
  "GEOG",
  "GIS",
  "HIST",
  "IE",
  "LA",
  "LING",
  "MATH",
  "MATS",
  "ME",
  "MGMT",
  "MICB",
  "NSCI",
  "PHIL",
  "PHSL",
  "PHYS",
  "PLPA",
  "PSY",
  "STAT",
  "WRIT",
];

function stripHtml(raw) {
  return String(raw || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|ul|ol|div|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function normalizeCode(raw) {
  const cleaned = String(raw || "").trim().toUpperCase().replace(/^1(?=[A-Z]{2,5})/, "");
  const m = cleaned.match(/^([A-Z]{2,5})\s*([0-9][0-9A-Z*]{2,5})$/);
  if (m) return `${m[1]} ${m[2]}`;
  return cleaned.replace(/\s+/g, " ");
}

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function parseOfferings(raw) {
  const txt = String(raw || "").toLowerCase();
  const out = [];
  if (txt.includes("fall")) out.push("Fall");
  if (txt.includes("spring")) out.push("Spring");
  if (txt.includes("summer")) out.push("Summer");
  return out;
}

const EQUIV_GROUPS = {
  "MATH 1271": ["MATH 1271", "MATH 1371", "MATH 1571H"],
  "MATH 1371": ["MATH 1271", "MATH 1371", "MATH 1571H"],
  "MATH 1571H": ["MATH 1271", "MATH 1371", "MATH 1571H"],
  "MATH 1272": ["MATH 1272", "MATH 1372", "MATH 1572H"],
  "MATH 1372": ["MATH 1272", "MATH 1372", "MATH 1572H"],
  "MATH 1572H": ["MATH 1272", "MATH 1372", "MATH 1572H"],
  "MATH 2243": ["MATH 2243", "MATH 2373", "MATH 2574H"],
  "MATH 2373": ["MATH 2243", "MATH 2373", "MATH 2574H"],
  "MATH 2574H": ["MATH 2243", "MATH 2373", "MATH 2574H"],
  "MATH 2263": ["MATH 2263", "MATH 2374", "MATH 2573H"],
  "MATH 2374": ["MATH 2263", "MATH 2374", "MATH 2573H"],
  "MATH 2573H": ["MATH 2263", "MATH 2374", "MATH 2573H"],
  "PHYS 1301": ["PHYS 1301W", "PHYS 1401V", "PHYS 1221"],
  "PHYS 1301W": ["PHYS 1301W", "PHYS 1401V", "PHYS 1221"],
  "PHYS 1401V": ["PHYS 1301W", "PHYS 1401V", "PHYS 1221"],
  "PHYS 1302": ["PHYS 1302W", "PHYS 1402V", "PHYS 1222"],
  "PHYS 1302W": ["PHYS 1302W", "PHYS 1402V", "PHYS 1222"],
  "PHYS 1402V": ["PHYS 1302W", "PHYS 1402V", "PHYS 1222"],
  "CHEM 1061": ["CHEM 1061", "CHEM 1071", "CHEM 1071H", "CHEM 1081"],
  "CHEM 1071": ["CHEM 1061", "CHEM 1071", "CHEM 1071H", "CHEM 1081"],
  "CHEM 1071H": ["CHEM 1061", "CHEM 1071", "CHEM 1071H", "CHEM 1081"],
  "CHEM 1062": ["CHEM 1062", "CHEM 1072", "CHEM 1072H", "CHEM 1082"],
  "CHEM 1072": ["CHEM 1062", "CHEM 1072", "CHEM 1072H", "CHEM 1082"],
  "CHEM 1072H": ["CHEM 1062", "CHEM 1072", "CHEM 1072H", "CHEM 1082"],
  "CSCI 1933": ["CSCI 1933", "CSCI 1933H", "CSCI 1913"],
  "CSCI 1933H": ["CSCI 1933", "CSCI 1933H", "CSCI 1913"],
  "CSCI 1913": ["CSCI 1913", "CSCI 1933", "CSCI 1933H"],
  "CSCI 2011": ["CSCI 2011", "CSCI 2011H"],
  "CSCI 2011H": ["CSCI 2011", "CSCI 2011H"],
};

function expandWithEquiv(codes) {
  const out = new Set();
  for (const c of codes) {
    out.add(c);
    if (EQUIV_GROUPS[c]) {
      for (const eq of EQUIV_GROUPS[c]) out.add(eq);
    }
  }
  return Array.from(out);
}

/**
 * Splits a top-level string by delimiter ignoring delimiters inside (...) or [...].
 */
function splitTopLevel(str, regexSep) {
  const parts = [];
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

const NON_DEPT_WORDS = new Set([
  "IN", "OR", "OF", "AND", "FOR", "TO", "BY", "AT", "ON", "AS", "IS", "BE",
  "FROM", "WITH", "INTO", "THE", "ANY", "ALL", "ONE", "TWO", "SIX", "BOTH",
  "MIN", "MAX", "GPA", "ONLY", "TAKE", "PASS", "PRE", "REQ", "SEM", "PER",
  "MAY", "NOT", "THAN", "MORE", "LESS", "EQUIV", "GRADE", "LEVEL", "UNITS",
]);

function extractCodesFromFragment(fragment, defaultDept) {
  const codes = [];
  let lastDept = defaultDept;
  const tokens = fragment.match(/\b(?:[A-Za-z]{2,5}\s*)?\d{4}[A-Za-z]?\b/g) || [];
  for (const tok of tokens) {
    const full = tok.match(/^([A-Za-z]{2,5})\s*(\d{4}[A-Za-z]?)$/);
    if (full) {
      const candidateDept = full[1].toUpperCase();
      if (NON_DEPT_WORDS.has(candidateDept)) {
        // English preposition/word like "in 3401" or "or 2373": inherit department context!
        if (lastDept) codes.push(`${lastDept} ${full[2].toUpperCase()}`);
      } else {
        lastDept = candidateDept;
        codes.push(`${lastDept} ${full[2].toUpperCase()}`);
      }
    } else if (/^\d{4}[A-Za-z]?$/.test(tok) && lastDept) {
      codes.push(`${lastDept} ${tok.toUpperCase()}`);
    }
  }
  return codes;
}

function parsePrerequisitesAst(rawPrereq, ownDept) {
  if (!rawPrereq) return [];
  let text = stripHtml(rawPrereq)
    .replace(/^\d{5,}\s+created.*?(?=prereq:|co-?requisite:|$)/i, "")
    .replace(/^.*?(?:enforced\s+)?(?:prereq(?:uisite)?s?|co-?requisite?s?)\s*:\s*/i, "")
    .trim();

  if (!text || /^none\b/i.test(text)) return [];
  // Strip trailing standing/consent alternatives like "or Graduate Student Standing" / "or instr consent"
  text = text
    .replace(/\b(?:or|;)\s*(?:graduate student(?:\s+standing)?|grad(?:uate)?\s+student|instr(?:uctor)?\s+(?:consent|permission|approval)|dept(?:artment)?\.?\s*(?:consent|permission|approval)|consent\s+of\s+instructor).*$/i, "")
    .trim();

  // Strip wrapping brackets if top-level is wrapped in [...] or (...)
  const unwrap = (s) => {
    let t = s.trim();
    while (
      (t.startsWith("[") && t.endsWith("]")) ||
      (t.startsWith("(") && t.endsWith(")"))
    ) {
      let depth = 0;
      let balanced = true;
      for (let i = 0; i < t.length - 1; i++) {
        if (t[i] === "[" || t[i] === "(") depth++;
        else if (t[i] === "]" || t[i] === ")") {
          depth--;
          if (depth === 0) {
            balanced = false;
            break;
          }
        }
      }
      if (balanced) t = t.slice(1, -1).trim();
      else break;
    }
    return t;
  };

  text = unwrap(text);
  // Split conjunctions by top-level ; or , or "and"
  const clauses = splitTopLevel(text, /^(?:;|,|\band\b|\&)/i);
  const ast = [];
  let inheritedDept = ownDept;

  for (let clause of clauses) {
    clause = unwrap(clause);
    if (!clause) continue;
    // If placement test option is listed (e.g. "placement test or grade of C- in 1151"), placement waives hard block
    if (/placement\s+(?:test|exam|score)/i.test(clause)) continue;

    // Handle inner AND inside brackets if a top-level chunk was e.g. "(CSCI 1933 or 1913) and CSCI 2011"
    const subAnds = splitTopLevel(clause, /^(?:;|,|\band\b|\&)/i);
    for (let sub of subAnds) {
      sub = unwrap(sub);
      if (!sub || /placement\s+(?:test|exam|score)/i.test(sub)) continue;
      if (/^(?:CSE|CSci|CompE|EE|AEM|ME|BMEN|ChEn|upper div|grad|honors|major|junior|senior)/i.test(sub) && !/\d{4}/.test(sub)) {
        continue;
      }
      const allowConcurrent =
        /concurrent|coreq|co-req|&\s*[A-Z]*\d{4}|current registration/i.test(sub);
      // Avoid picking recommended courses ("CSCI 3081W recommended") unless also required
      const cleanSub = sub.replace(/\brecommended.*$/i, "").trim();
      const extracted = extractCodesFromFragment(cleanSub, inheritedDept);
      if (extracted.length > 0) {
        const mDept = extracted[extracted.length - 1].split(" ")[0];
        inheritedDept = mDept;
        const expanded = expandWithEquiv(extracted);
        ast.push({ anyOf: expanded, allowConcurrent });
      }
    }
  }
  return ast;
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, { ...options, headers: HEADERS });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

async function main() {
  console.log("1. Fetching all active programs from Coursedog...");
  const allPrograms = [];
  for (let skip = 0; skip < 1400; skip += 200) {
    const res = await fetchJson(
      `https://app.coursedog.com/api/v1/cm/umn_umntc_peoplesoft/programs/search/%24filters?catalogId=${CATALOG_ID}&limit=200&skip=${skip}`,
    );
    allPrograms.push(...(res.data || []));
    if (allPrograms.length >= res.listLength || !res.data?.length) break;
  }
  console.log(`Fetched ${allPrograms.length} total programs.`);

  console.log("2. Fetching all Coursedog courseSets...");
  const rawCourseSets = await fetchJson(
    "https://app.coursedog.com/api/v1/cm/umn_umntc_peoplesoft/courseSets",
  );
  const courseSetMap = new Map();
  if (Array.isArray(rawCourseSets)) {
    for (const cs of rawCourseSets) courseSetMap.set(cs.id || cs._id, cs);
  } else {
    for (const [k, cs] of Object.entries(rawCourseSets)) {
      courseSetMap.set(k, cs);
      if (cs?.id) courseSetMap.set(cs.id, cs);
    }
  }
  console.log(`Loaded ${courseSetMap.size} courseSet entries.`);

  console.log("3. Fetching courses for CSE & supporting subjects + LibEd courses...");
  const rawCoursesByGroupId = new Map();
  const rawCoursesByCode = new Map();

  for (const subj of RELEVANT_SUBJECTS) {
    for (let skip = 0; skip < 1000; skip += 250) {
      const res = await fetchJson(
        `https://app.coursedog.com/api/v1/cm/umn_umntc_peoplesoft/courses/search/%24filters?limit=250&skip=${skip}&catalogId=${CATALOG_ID}`,
        {
          method: "POST",
          body: JSON.stringify({
            condition: "and",
            filters: [
              {
                id: "subjectCode-course",
                name: "subjectCode",
                inputType: "text",
                group: "course",
                type: "is",
                value: subj,
              },
            ],
          }),
        },
      );
      for (const c of res.data || []) {
        const code = normalizeCode(`${c.subjectCode} ${c.courseNumber}`);
        if (c.courseGroupId && !rawCoursesByGroupId.has(c.courseGroupId)) {
          rawCoursesByGroupId.set(c.courseGroupId, c);
        }
        if (!rawCoursesByCode.has(code)) {
          rawCoursesByCode.set(code, c);
        }
      }
      if (!res.data?.length || skip + 250 >= res.listLength) break;
    }
  }

  // Collect every courseGroupId referenced in the 19 target majors + courseSets used by them
  const targetPrograms = [];
  const missingGroupIds = new Set();
  for (const meta of CSE_PROGRAM_META) {
    const prog = allPrograms.find((p) => p.code === meta.code);
    if (!prog) throw new Error(`Missing Coursedog program for ${meta.code}`);
    targetPrograms.push({ meta, prog });

    function collectRefs(node) {
      if (!node) return;
      if (Array.isArray(node.value?.values)) {
        for (const v of node.value.values) {
          for (const id of v.value || []) {
            if (/^\d+$/.test(String(id))) {
              if (!rawCoursesByGroupId.has(String(id))) missingGroupIds.add(String(id));
            } else {
              const cs = courseSetMap.get(String(id));
              for (const gid of cs?.dynamicCourseList || []) {
                if (!rawCoursesByGroupId.has(String(gid))) missingGroupIds.add(String(gid));
              }
            }
          }
        }
      }
      for (const sr of node.subRules || []) collectRefs(sr);
    }
    for (const g of prog.requisites?.requisitesSimple || []) {
      for (const r of g.rules || []) collectRefs(r);
    }
  }

  console.log(`Missing referenced courseGroupIds to fetch individually: ${missingGroupIds.size}`);
  const missingArr = Array.from(missingGroupIds);
  for (let i = 0; i < missingArr.length; i += 40) {
    const batch = missingArr.slice(i, i + 40);
    const res = await fetchJson(
      `https://app.coursedog.com/api/v1/cm/umn_umntc_peoplesoft/courses/search/%24filters?limit=100&catalogId=${CATALOG_ID}`,
      {
        method: "POST",
        body: JSON.stringify({
          condition: "or",
          filters: batch.map((gid) => ({
            id: "courseGroupId-course",
            name: "courseGroupId",
            inputType: "text",
            group: "course",
            type: "is",
            value: gid,
          })),
        }),
      },
    );
    for (const c of res.data || []) {
      const code = normalizeCode(`${c.subjectCode} ${c.courseNumber}`);
      if (c.courseGroupId && !rawCoursesByGroupId.has(c.courseGroupId)) {
        rawCoursesByGroupId.set(c.courseGroupId, c);
      }
      if (!rawCoursesByCode.has(code)) {
        rawCoursesByCode.set(code, c);
      }
    }
  }

  // Also fetch 300 representative Liberal Education / Writing Intensive courses for multi-tag planning
  for (const attrFilter of [
    "CLE - TS",
    "CLE - AH",
    "CLE - HIS",
    "CLE - LITR",
    "CLE - SOCS",
    "CLE - BIOL",
    "CLE - ENV",
    "CLE - GP",
    "CLE - CIV",
    "CLE - DSJ",
  ]) {
    const res = await fetchJson(
      `https://app.coursedog.com/api/v1/cm/umn_umntc_peoplesoft/courses/search/%24filters?limit=25&catalogId=${CATALOG_ID}`,
      {
        method: "POST",
        body: JSON.stringify({
          condition: "and",
          filters: [
            {
              id: "attributes-course",
              name: "attributes",
              inputType: "text",
              group: "course",
              type: "contains",
              value: attrFilter,
            },
          ],
        }),
      },
    );
    for (const c of res.data || []) {
      const code = normalizeCode(`${c.subjectCode} ${c.courseNumber}`);
      if (c.courseGroupId && !rawCoursesByGroupId.has(c.courseGroupId)) {
        rawCoursesByGroupId.set(c.courseGroupId, c);
      }
      if (!rawCoursesByCode.has(code)) {
        rawCoursesByCode.set(code, c);
      }
    }
  }

  // Normalize group rules cleanly
  function resolveIdsToCodes(ids) {
    const out = [];
    for (const rawId of ids || []) {
      if (typeof rawId === "string" && /^[A-Z]{2,5}\s+\dxxx$/i.test(rawId.trim())) {
      continue;
    }
    const sid = String(rawId);
      if (/^\d+$/.test(sid)) {
        const c = rawCoursesByGroupId.get(sid);
        if (c) out.push(normalizeCode(`${c.subjectCode} ${c.courseNumber}`));
      } else {
        const cs = courseSetMap.get(sid);
        for (const gid of cs?.dynamicCourseList || []) {
          const c = rawCoursesByGroupId.get(String(gid));
          if (c) out.push(normalizeCode(`${c.subjectCode} ${c.courseNumber}`));
        }
      }
    }
    return Array.from(new Set(out));
  }

  function extractTextWildcards(valuesList, text) {
    const prefs = new Set();
    for (const v of valuesList || []) {
      for (const id of v.value || []) {
        const m = String(id).trim().match(/^([A-Z]{2,5})\s*(\d)xxx$/i);
        if (m) prefs.add(`${m[1].toUpperCase()} ${m[2]}`);
      }
    }
    for (const m of String(text || "").matchAll(/\b([A-Z]{2,5})\s*(\d)xxx(?:\s*\/\s*(\d)xxx)?/g)) {
      const dept = m[1];
      if (/^(THE|AND|FOR|ALL|ANY|MAX|MIN)$/i.test(dept)) continue;
      prefs.add(`${dept} ${m[2]}`);
      if (m[3]) prefs.add(`${dept} ${m[3]}`);
    }
    if (/4xxx\s+or\s+higher\s+CEGE/i.test(text) || /4xxx\s+or\s+higher\s+electives\s+offered\s+by\s+the\s+Department\s+of\s+Civil/i.test(text)) {
      prefs.add("CEGE 4");
      prefs.add("CEGE 5");
    }
    if (/4xxx\s+or\s+higher\s+(?:electives\s+offered\s+by\s+the\s+Department\s+of\s+Earth|ESCI)/i.test(text)) {
      prefs.add("ESCI 4");
      prefs.add("ESCI 5");
    }
    if (/EE\s*4xxx\/5xxx.*CSCI\s*4xxx\/5xxx/i.test(text)) {
      prefs.add("EE 4");
      prefs.add("EE 5");
      prefs.add("CSCI 4");
      prefs.add("CSCI 5");
    }
    if (/CSCI.*BIOL|computer\/data science \(CSCI\).*biology \(BIOL\)/i.test(text)) {
      prefs.add("CSCI 1");
      prefs.add("CSCI 2");
      prefs.add("CSCI 3");
      prefs.add("CSCI 4");
      prefs.add("BIOL 1");
      prefs.add("BIOL 2");
      prefs.add("BIOL 3");
      prefs.add("BIOL 4");
    }
    return Array.from(prefs);
  }

  function extractCreditsFromNotes(notesText, fallbackCredits) {
    if (fallbackCredits && fallbackCredits > 0) return fallbackCredits;
    const patterns = [
      /complete\s+(\d+)\s+total\s+(?:technical\s+elective\s+)?credits?/i,
      /(?:total\s+of|must\s+total|complete\s+(?:a\s+total\s+of)?)\s+(\d+)\s+(?:total\s+)?(?:technical\s+elective\s+)?credits?/i,
      /(?:minimum\s+of|earn\s+at\s+least|take)\s+(\d+)\s+(?:total\s+)?(?:technical\s+elective\s+)?credits?/i,
      /remainder\s+of\s+the\s+(\d+)[\s-]+credit\s+technical\s+elective/i,
    ];
    for (const pat of patterns) {
      const m = String(notesText || "").match(pat);
      if (m) {
        const val = Number(m[1]);
        if (val >= 1 && val <= 60) return val;
      }
    }
    return null;
  }

  function estimateCourseCredits(code) {
    const c = rawCoursesByCode.get(code);
    const cr = Number(c?.credits?.creditHours?.min ?? 3);
    return Number.isFinite(cr) && cr > 0 ? cr : 3;
  }

  function convertRule(rule, depth = 0, ctx = { insideElective: false, groupName: "" }) {
    const name = (rule.name || "").trim();
    const notesText = stripHtml(rule.notes || rule.description || "");
    const rawMinCredits =
      typeof rule.minCredits === "number" && rule.minCredits > 0
        ? rule.minCredits
        : typeof rule.credits === "number" && rule.credits > 0
          ? rule.credits
          : null;
    // Fix Coursedog typo on ISyE IE Electives where minCredits=2, minCourses=8 while text says "total of 19 credits"
    let minCredits =
      rawMinCredits === 2 && /total\s+of\s+19\s+credits/i.test(notesText)
        ? 19
        : extractCreditsFromNotes(notesText, rawMinCredits);
    const maxCredits =
      typeof rule.maxCredits === "number" && rule.maxCredits > 0 ? rule.maxCredits : null;
    const minCourses =
      typeof rule.minCourses === "number" && rule.minCourses > 0
        ? (minCredits === 19 && rule.minCourses === 8 ? null : rule.minCourses)
        : null;
    const maxCourses =
      typeof rule.maxCourses === "number" && rule.maxCourses > 0 ? rule.maxCourses : null;

    const isElectiveContext =
      ctx.insideElective ||
      /elective|writing intensive|other technical|additional/i.test(`${ctx.groupName} ${name}`);

    if (rule.condition === "freeformText") {
      const wildcardPrefixes = extractTextWildcards([], notesText);
      return {
        id: rule.id || slugify(name) || `rule-${depth}`,
        name: name || "Additional Requirement",
        kind: wildcardPrefixes.length > 0 ? "wildcard_pool" : "note",
        logic: "allOf",
        minCredits,
        maxCredits,
        minCourses,
        maxCourses,
        clauses: [],
        wildcardPrefixes,
        notes: notesText || undefined,
        subRules: [],
      };
    }

    if (Array.isArray(rule.subRules) && rule.subRules.length > 0) {
      const subRules = rule.subRules
        .map((sr, i) =>
          convertRule(sr, depth + 1 + i * 0.01, {
            insideElective: isElectiveContext,
            groupName: ctx.groupName,
          }),
        )
        .filter(Boolean);
      return {
        id: rule.id || slugify(name) || `rule-${depth}`,
        name: name || "Requirement Block",
        kind: "group",
        logic: rule.condition === "anyOf" ? "anyOf" : "allOf",
        minCredits,
        maxCredits,
        minCourses,
        maxCourses,
        clauses: [],
        wildcardPrefixes: extractTextWildcards([], notesText),
        notes: notesText || undefined,
        subRules,
      };
    }

    // Leaf course rule
    const values = rule.value?.values || [];
    const wildcardPrefixes = extractTextWildcards(values, notesText);
    const clauses = [];
    const isUpperDivWi = /writing intensive/i.test(`${ctx.groupName} ${name}`);
    for (const v of values) {
      const codes = resolveIdsToCodes(v.value || []);
      if (codes.length === 0) continue;
      if (v.logic === "and") {
        for (const code of codes) {
          clauses.push({ anyOf: [code] });
        }
      } else {
        clauses.push({ anyOf: codes });
      }
    }

    const totalPoolCodes = clauses.reduce((s, c) => s + c.anyOf.length, 0);
    const estTotalCredits = clauses.reduce(
      (s, c) => s + Math.min(...c.anyOf.map(estimateCourseCredits)),
      0,
    );
    const cond = String(rule.condition || "");
    const singleCourseMandatory =
      clauses.length === 1 && clauses[0].anyOf.length === 1 && !/optional|up to|learning abroad|science and society|research|co-op|honors thesis/i.test(name);

    let kind = "pool";
    if (singleCourseMandatory && minCourses !== 0 && minCredits !== 0) {
      kind = "exact_all";
    } else if (
      clauses.length === 1 &&
      clauses[0].anyOf.length > 1 &&
      (!minCourses || minCourses === 1) &&
      !isUpperDivWi
    ) {
      kind = "choose_one";
    } else if (
      clauses.length > 0 &&
      !isUpperDivWi &&
      !/elective|approved|option|research|other|additional|co-op|topics|gdes|math-oriented|build courses|honors/i.test(name) &&
      !(/completedAtLeastXOf/i.test(cond)) &&
      maxCourses !== 1 &&
      minCredits !== 0 &&
      minCourses !== 0 &&
      (
        (minCourses != null && minCourses >= clauses.length && clauses.length <= 20) ||
        (!isElectiveContext &&
          clauses.length <= 10 &&
          (minCredits == null || estTotalCredits <= minCredits + 1) &&
          (maxCourses == null || maxCourses >= clauses.length))
      )
    ) {
      kind = "exact_all";
    } else if (wildcardPrefixes.length > 0 && clauses.length === 0) {
      kind = "wildcard_pool";
    } else if (totalPoolCodes === 0 && wildcardPrefixes.length === 0) {
      kind = "note";
    }

    return {
      id: rule.id || slugify(name) || `leaf-${depth}`,
      name: name || "Course Requirement",
      kind,
      logic: rule.condition === "anyOf" ? "anyOf" : "allOf",
      minCredits,
      maxCredits,
      minCourses,
      maxCourses,
      clauses,
      wildcardPrefixes,
      notes: notesText || undefined,
      subRules: [],
    };
  }

  const normalizedPrograms = [];
  for (const { meta, prog } of targetPrograms) {
    const sampleLinkMatch = String(prog.customFields?.cdSamplePlanLink || "").match(
      /href="([^"]+)"/i,
    );
    const groups = [];
    for (const g of prog.requisites?.requisitesSimple || []) {
      const gName = (g.name || "").trim();
      const rawRules = g.rules || [];
      if (rawRules.length === 0) continue;
      // Exclude Graduate IDP (Integrated Degree Program B.S./M.S.) informational blocks
      if (/^Integrated\b|IDP|B\.S\.\s*\/\s*M\.S\.|B\.A\.E\.M\.\/|B\.C\.E\.\/|B\.GeoE\.\/|B\.Comp\.E\.\/|B\.I\.Sy\.E\./i.test(gName)) {
        continue;
      }

      const isUpperDivWi = /Writing Intensive within the Major/i.test(gName);
      const isAdmission = /Admission Requirement/i.test(gName);
      const isSubplan = meta.subplanGroups.includes(gName);

      const rules = rawRules
        .map((r, i) => convertRule(r, i, { insideElective: /elective/i.test(gName), groupName: gName }))
        .filter((r) => {
          if (!r) return false;
          // Drop pure informational Custom Sub-Plan note without rules/wildcards
          if (r.kind === "note" && !r.clauses.length && !r.wildcardPrefixes.length && /custom sub-plan/i.test(r.name)) {
            return false;
          }
          return true;
        });

      if (rules.length === 0) continue;

      groups.push({
        id: g.id || slugify(gName),
        name: gName,
        category: isUpperDivWi
          ? "upper_div_wi"
          : isAdmission
            ? "admission"
            : /Elective/i.test(gName)
              ? "tech_electives"
              : "major_core",
        isSubplan,
        subplanId: isSubplan ? slugify(gName) : null,
        rules,
      });
    }

    const totalDegreeCredits = Number(prog.customFields?.cdProgramCreditsDegreeMin) || 120;
    const majorCredits = Number(prog.customFields?.cdProgramCreditsProgramMin) || 80;

    normalizedPrograms.push({
      programCode: meta.code,
      name: meta.shortName,
      degreeType: meta.degreeType,
      displayName: `${meta.shortName} (${meta.degreeType})`,
      catalogDisplayName: prog.catalogDisplayName || prog.name,
      college: "College of Science and Engineering",
      departmentName: prog.departments?.[0] || "TIOT",
      sourceUrl: `https://umtc.catalog.prod.coursedog.com/programs/${meta.code}`,
      samplePlanUrl: sampleLinkMatch ? sampleLinkMatch[1] : null,
      subplans: meta.subplanGroups.map((sName) => ({
        id: slugify(sName),
        label: sName,
      })),
      defaultSubplanId: meta.defaultSubplanGroup ? slugify(meta.defaultSubplanGroup) : null,
      thresholds: {
        totalDegreeCredits,
        majorCredits,
        minUmnCredits: 30,
        minFinalUmnCredits: 15,
        minUpperDivisionMajorCredits: Math.min(32, Math.max(20, Math.round(majorCredits * 0.3))),
        maxSGradeCredits: 20,
        minOverallGpa: 2.0,
        minTechnicalGpa: 2.0,
        transferExemptFirstYearExperience: true,
      },
      requirementGroups: groups,
    });
  }

  // Filter out existing EE courses from umn-cse-courses-extra.json so umn-ee-courses.json remains untouched & authoritative
  const existingEe = JSON.parse(
    fs.readFileSync(path.resolve("src/data/umn-ee-courses.json"), "utf8"),
  );
  const eeCodes = new Set(existingEe.map((c) => normalizeCode(c.code)));

  const cseCoreDepts = new Set([
    "AEM", "AST", "BBE", "BMEN", "CEGE", "CHEM", "CHEN", "CSCI", "CSE",
    "DSCI", "EE", "ESCI", "IE", "MATH", "MATS", "ME", "PHYS", "STAT", "WRIT",
  ]);
  const referencedInPrograms = new Set();
  for (const prog of normalizedPrograms) {
    function collectProgramCodes(r) {
      for (const c of r.clauses || []) {
        for (const code of c.anyOf || []) referencedInPrograms.add(code);
      }
      for (const s of r.subRules || []) collectProgramCodes(s);
    }
    for (const g of prog.requirementGroups) {
      for (const r of g.rules) collectProgramCodes(r);
    }
  }
  // Include transitive prerequisites of referenced courses & CSE courses
  const prereqClosure = new Set(referencedInPrograms);
  for (const [code, c] of rawCoursesByCode.entries()) {
    const level = Number(String(c.courseNumber || "").match(/^(\d)/)?.[1] || "0") * 1000;
    const dept = String(c.subjectCode || "").toUpperCase();
    if (cseCoreDepts.has(dept) && level > 0 && level <= 5999) {
      prereqClosure.add(code);
    }
  }

  const extraCourses = [];
  for (const [code, c] of Array.from(rawCoursesByCode.entries()).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    if (eeCodes.has(code)) continue;
    const attrs = Array.isArray(c.attributes) ? c.attributes : [];
    const numStr = String(c.courseNumber || "").toUpperCase();
    const level = Number(numStr.match(/^(\d{4})/)?.[1]?.[0] || "0") * 1000;
    if (level < 1000 || /\bspecial\s+exam\b/i.test(String(c.name || ""))) continue;
    const hasCle = attrs.some((a) => a.startsWith("CLE - "));
    if (!prereqClosure.has(code) && !(hasCle && level <= 4999)) continue;
    const tcle = Array.isArray(c.customFields?.cdCourseTCLE) ? c.customFields.cdCourseTCLE : [];
    const libEdTags = Array.from(
      new Set([
        ...tcle,
        ...attrs
          .filter((a) => a.startsWith("CLE - "))
          .map((a) => a.replace(/^CLE\s*-\s*[A-Z]+\s*\(([^)]+)\).*$/, "$1").trim()),
      ]),
    );
    const isWi =
      numStr.endsWith("W") ||
      numStr.endsWith("V") ||
      Boolean(c.customFields?.cdCourseTCWI) ||
      attrs.some((a) => /writing intensive/i.test(a));

    const typRaw = c.courseTypicallyOffered || "";
    const typical = parseOfferings(typRaw);
    const descFull = stripHtml(c.description || "");
    const rawPrereqMatch = descFull.match(/\bprereq(?:uisite)?s?:\s*(.+)$/im);
    const cfPrereq = c.customFields?.cdCourseDefineNewPrereq
      ? stripHtml(c.customFields.cdCourseDefineNewPrereq)
      : "";
    const prereqRaw = rawPrereqMatch ? rawPrereqMatch[1].trim() : cfPrereq;

    const cMin = Number(c.credits?.creditHours?.min ?? 3);
    const cMax = Number(c.credits?.creditHours?.max ?? cMin);
    const cleanTitle = String(c.name || code).trim();
    const cleanDescription =
      descFull.replace(/\bprereq(?:uisite)?s?:.*$/im, "").trim() ||
      `${cleanTitle} (${code}, ${Number.isFinite(cMin) && cMin > 0 ? cMin : 3} cr) in the UMN Twin Cities course catalog.`;

    extraCourses.push({
      code,
      department: String(c.subjectCode || "").toUpperCase(),
      course_number: numStr,
      title: cleanTitle,
      description: cleanDescription,
      credits_min: Number.isFinite(cMin) && cMin > 0 ? cMin : 3,
      credits_max: Number.isFinite(cMax) && cMax >= cMin ? cMax : Math.max(cMin, 3),
      prerequisites_raw: prereqRaw,
      prerequisites_ast: parsePrerequisitesAst(prereqRaw, String(c.subjectCode || "").toUpperCase()),
      typical_offerings: typical,
      typical_offerings_label: typRaw || "Offering Unverified",
      offering_confidence: typical.length > 0 ? "verified_catalog" : "unverified",
      is_writing_intensive: isWi,
      lib_ed_tags: libEdTags,
      career_tags: [],
      source: "UMN Twin Cities Coursedog Catalog",
      coursedog_url: c.courseGroupId
        ? `https://umtc.catalog.prod.coursedog.com/courses/${c.courseGroupId}`
        : null,
      last_verified_at: new Date().toISOString().slice(0, 19) + "Z",
      grade_stats: null,
    });
  }

  fs.writeFileSync(
    path.resolve("src/data/umn-cse-programs.json"),
    JSON.stringify(normalizedPrograms, null, 2) + "\n",
    "utf8",
  );
  fs.writeFileSync(
    path.resolve("src/data/umn-cse-courses-extra.json"),
    JSON.stringify(extraCourses, null, 2) + "\n",
    "utf8",
  );

  console.log(
    `Done! Wrote ${normalizedPrograms.length} CSE programs and ${extraCourses.length} extra courses.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
