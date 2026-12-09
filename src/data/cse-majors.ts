export const DEFAULT_PROGRAM_CODE = "026421707";

export interface CseSubplanMeta {
  id: string;
  label: string;
}

export interface CseMajorSummary {
  programCode: string;
  name: string;
  degreeType: string;
  displayName: string;
  sourceUrl: string;
  samplePlanUrl: string | null;
  subplans: CseSubplanMeta[];
  defaultSubplanId: string | null;
}

export const CSE_MAJORS: CseMajorSummary[] = [
  {
    programCode: "000821107",
    name: "Aerospace Engineering & Mechanics",
    degreeType: "B.A.E.M.",
    displayName: "Aerospace Engineering & Mechanics (B.A.E.M.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/000821107",
    samplePlanUrl: "https://sampleplan.umn.edu/node/626",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "011624207",
    name: "Astrophysics",
    degreeType: "B.S.Astrop.",
    displayName: "Astrophysics (B.S.Astrop.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/011624207",
    samplePlanUrl: "https://sampleplan.umn.edu/node/631",
    subplans: [
      { id: "astrophysics-no-specialization", label: "Astrophysics (Standard / No Specialization)" },
      { id: "secondary-education", label: "Secondary Education" },
    ],
    defaultSubplanId: "astrophysics-no-specialization",
  },
  {
    programCode: "013428907",
    name: "Biomedical Engineering",
    degreeType: "B.Bm.E.",
    displayName: "Biomedical Engineering (B.Bm.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/013428907",
    samplePlanUrl: "https://sampleplan.umn.edu/node/636",
    subplans: [
      { id: "bioelectricity-bioinstrumentation", label: "Bioelectricity / Bioinstrumentation" },
      { id: "biomaterials", label: "Biomaterials" },
      { id: "biomechanics", label: "Biomechanics" },
      { id: "biomedical-transport-processes", label: "Biomedical Transport Processes" },
      { id: "cell-and-molecular-bioengineering", label: "Cell and Molecular Bioengineering" },
      { id: "cell-and-tissue-engineering", label: "Cell and Tissue Engineering" },
      { id: "digital-health", label: "Digital Health" },
      { id: "medical-device-design", label: "Medical Device Design" },
      { id: "neural-engineering", label: "Neural Engineering" },
    ],
    defaultSubplanId: "bioelectricity-bioinstrumentation",
  },
  {
    programCode: "216629107",
    name: "Bioproducts & Biosystems Engineering",
    degreeType: "B.B.B.E.",
    displayName: "Bioproducts & Biosystems Engineering (B.B.B.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/216629107",
    samplePlanUrl: "https://sampleplan.umn.edu/node/641",
    subplans: [
      { id: "environmental-and-ecological-engineering", label: "Environmental & Ecological Engineering" },
      { id: "bioproducts-engineering", label: "Bioproducts Engineering" },
      { id: "food-engineering", label: "Food Engineering" },
    ],
    defaultSubplanId: "environmental-and-ecological-engineering",
  },
  {
    programCode: "016021407",
    name: "Chemical Engineering",
    degreeType: "B.Ch.E.",
    displayName: "Chemical Engineering (B.Ch.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/016021407",
    samplePlanUrl: "https://sampleplan.umn.edu/node/646",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "016827007",
    name: "Chemistry",
    degreeType: "B.S.Chem.",
    displayName: "Chemistry (B.S.Chem.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/016827007",
    samplePlanUrl: "https://sampleplan.umn.edu/node/651",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "018021607",
    name: "Civil Engineering",
    degreeType: "B.C.E.",
    displayName: "Civil Engineering (B.C.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/018021607",
    samplePlanUrl: "https://sampleplan.umn.edu/node/656",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "018326107",
    name: "Computer Engineering",
    degreeType: "B.Comp.E.",
    displayName: "Computer Engineering (B.Comp.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/018326107",
    samplePlanUrl: "https://sampleplan.umn.edu/twin-cities/computer-engineering-bcompe",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "019627107",
    name: "Computer Science",
    degreeType: "B.S. Comp.Sc.",
    displayName: "Computer Science (B.S. Comp.Sc.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/019627107",
    samplePlanUrl: "https://sampleplan.umn.edu/node/666",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "231329907",
    name: "Data Science",
    degreeType: "B.S.D.S.",
    displayName: "Data Science (B.S.D.S.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/231329907",
    samplePlanUrl: "https://sampleplan.umn.edu/node/671",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "224429307",
    name: "Earth Sciences",
    degreeType: "B.S. Earth Sciences",
    displayName: "Earth Sciences (B.S.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/224429307",
    samplePlanUrl: "https://sampleplan.umn.edu/node/676",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "026421707",
    name: "Electrical Engineering",
    degreeType: "B.E.E.",
    displayName: "Electrical Engineering (B.E.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/026421707/requirements-5zPfg",
    samplePlanUrl: "https://sampleplan.umn.edu/node/681",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "101929707",
    name: "Environmental Engineering",
    degreeType: "B.Env.E.",
    displayName: "Environmental Engineering (B.Env.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/101929707",
    samplePlanUrl: "https://sampleplan.umn.edu/node/686",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "02652A107",
    name: "Environmental Geosciences",
    degreeType: "B.S.E.G.",
    displayName: "Environmental Geosciences (B.S.E.G.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/02652A107",
    samplePlanUrl: "https://sampleplan.umn.edu/node/691",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "035221807",
    name: "Geoengineering",
    degreeType: "B.GeoE.",
    displayName: "Geoengineering (B.GeoE.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/035221807",
    samplePlanUrl: "https://sampleplan.umn.edu/node/696",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "214929607",
    name: "Industrial & Systems Engineering",
    degreeType: "B.I.Sy.E.",
    displayName: "Industrial & Systems Engineering (B.I.Sy.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/214929607",
    samplePlanUrl: "https://sampleplan.umn.edu/node/701",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "052125507",
    name: "Materials Science & Engineering",
    degreeType: "B.Mat.S.E.",
    displayName: "Materials Science & Engineering (B.Mat.S.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/052125507",
    samplePlanUrl: "https://sampleplan.umn.edu/node/706",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "052027207",
    name: "Mathematics",
    degreeType: "B.S.Math.",
    displayName: "Mathematics (B.S.Math.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/052027207",
    samplePlanUrl: "https://sampleplan.umn.edu/node/711",
    subplans: [
      { id: "mathematics-no-sub-plan", label: "Mathematics (No Sub-Plan)" },
      { id: "financial-and-actuarial-mathematics", label: "Financial & Actuarial Mathematics" },
      { id: "computer-applications", label: "Computer Applications" },
      { id: "mathematics-education", label: "Mathematics Education" },
      { id: "mathematics-of-data-science", label: "Mathematics of Data Science" },
      { id: "mathematical-biology-genomics", label: "Mathematical Biology: Genomics" },
      { id: "mathematical-biology-physiology", label: "Mathematical Biology: Physiology" },
    ],
    defaultSubplanId: "mathematics-no-sub-plan",
  },
  {
    programCode: "052822207",
    name: "Mechanical Engineering",
    degreeType: "B.M.E.",
    displayName: "Mechanical Engineering (B.M.E.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/052822207",
    samplePlanUrl: "https://sampleplan.umn.edu/node/716",
    subplans: [],
    defaultSubplanId: null,
  },
  {
    programCode: "067627307",
    name: "Physics",
    degreeType: "B.S. Phys.",
    displayName: "Physics (B.S. Phys.)",
    sourceUrl: "https://umtc.catalog.prod.coursedog.com/programs/067627307",
    samplePlanUrl: "https://sampleplan.umn.edu/node/721",
    subplans: [
      { id: "professional", label: "Professional Physics" },
      { id: "biological", label: "Biological Physics" },
      { id: "computational", label: "Computational Physics" },
      { id: "engineering", label: "Engineering Physics" },
      { id: "secondary-education", label: "Secondary Education" },
    ],
    defaultSubplanId: "professional",
  },
];

const MAJOR_MAP = new Map<string, CseMajorSummary>(
  CSE_MAJORS.map((m) => [m.programCode, m]),
);

export function parseProgramSelectionKey(rawKey?: string | null): {
  programCode: string;
  subplanId: string | null;
} {
  const primaryPart = (rawKey ?? "").split("+")[0]?.trim() ?? "";
  if (!primaryPart) {
    return { programCode: DEFAULT_PROGRAM_CODE, subplanId: null };
  }
  const [rawCode, rawSub] = primaryPart.split(":");
  const major = MAJOR_MAP.get(rawCode) ?? MAJOR_MAP.get(DEFAULT_PROGRAM_CODE)!;
  const validSub =
    rawSub && major.subplans.some((s) => s.id === rawSub)
      ? rawSub
      : major.defaultSubplanId;
  return { programCode: major.programCode, subplanId: validSub };
}

export function formatProgramSelectionKey(
  programCode: string,
  subplanId?: string | null,
): string {
  const major = MAJOR_MAP.get(programCode);
  if (!major) return DEFAULT_PROGRAM_CODE;
  if (subplanId && major.subplans.some((s) => s.id === subplanId)) {
    return `${major.programCode}:${subplanId}`;
  }
  return major.programCode;
}

export function parseDualProgramSelectionKey(rawKey?: string | null): {
  programCode: string;
  subplanId: string | null;
  secondaryProgramCode: string | null;
  secondarySubplanId: string | null;
} {
  const cleaned = (rawKey ?? "").trim();
  if (!cleaned) {
    return {
      programCode: DEFAULT_PROGRAM_CODE,
      subplanId: null,
      secondaryProgramCode: null,
      secondarySubplanId: null,
    };
  }
  const [rawPrimary, rawSecondary] = cleaned.split("+");
  const primary = parseProgramSelectionKey(rawPrimary);
  if (!rawSecondary || !rawSecondary.trim()) {
    return {
      programCode: primary.programCode,
      subplanId: primary.subplanId,
      secondaryProgramCode: null,
      secondarySubplanId: null,
    };
  }
  const secondary = parseProgramSelectionKey(rawSecondary);
  if (secondary.programCode === primary.programCode) {
    return {
      programCode: primary.programCode,
      subplanId: primary.subplanId,
      secondaryProgramCode: null,
      secondarySubplanId: null,
    };
  }
  return {
    programCode: primary.programCode,
    subplanId: primary.subplanId,
    secondaryProgramCode: secondary.programCode,
    secondarySubplanId: secondary.subplanId,
  };
}

export function formatDualProgramSelectionKey(
  programCode: string,
  subplanId?: string | null,
  secondaryProgramCode?: string | null,
  secondarySubplanId?: string | null,
): string {
  const primaryKey = formatProgramSelectionKey(programCode, subplanId);
  if (!secondaryProgramCode || !secondaryProgramCode.trim()) {
    return primaryKey;
  }
  const parsedPrimary = parseProgramSelectionKey(primaryKey);
  const secKey = formatProgramSelectionKey(secondaryProgramCode, secondarySubplanId);
  const parsedSec = parseProgramSelectionKey(secKey);
  if (parsedSec.programCode === parsedPrimary.programCode) {
    return primaryKey;
  }
  return `${primaryKey}+${secKey}`;
}

export function getCseMajorSummary(programCodeOrKey?: string | null): CseMajorSummary {
  const { programCode } = parseProgramSelectionKey(programCodeOrKey);
  return MAJOR_MAP.get(programCode) ?? MAJOR_MAP.get(DEFAULT_PROGRAM_CODE)!;
}

export function detectProgramCodeFromApasHeader(
  rawProgramHeader?: string | null,
  rawTextSnippet?: string | null,
): string | null {
  const combined = `${rawProgramHeader ?? ""} ${rawTextSnippet ?? ""}`;
  // Check exact PeopleSoft PROGRAM CODE e.g. 1026400217 -> major prefix 0264 + degree 217
  const codeMatch = combined.match(/PROGRAM\s*CODE\s*:?\s*1?([0-9]{4})[0-9A-Z]{2}([0-9A-Z]{3})/i);
  if (codeMatch) {
    const prefix = codeMatch[1].toUpperCase();
    const deg = codeMatch[2].toUpperCase();
    const matched = CSE_MAJORS.find(
      (m) => m.programCode.startsWith(prefix) && m.programCode.slice(4, 7).toUpperCase() === deg,
    );
    if (matched) return matched.programCode;
  }
  for (const major of CSE_MAJORS) {
    if (combined.includes(major.programCode)) return major.programCode;
  }
  const lower = (rawProgramHeader ?? "").toLowerCase();
  if (lower) {
    for (const major of CSE_MAJORS) {
      if (lower.includes(major.name.toLowerCase().replace(" & ", " and "))) {
        return major.programCode;
      }
    }
  }
  return null;
}
