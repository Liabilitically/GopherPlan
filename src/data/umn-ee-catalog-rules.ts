export type RequirementRuleKind =
  | "university_credit_min"
  | "major_credit_min"
  | "upper_division_major_min"
  | "all_of_groups"
  | "any_of_paths"
  | "course_list_all"
  | "course_list_any"
  | "lab_requirement"
  | "core_ee_upper_min"
  | "additional_tech_electives"
  | "breadth_and_depth"
  | "writing_intensive"
  | "liberal_education";

export interface CourseAlternativeGroup {
  id: string;
  label: string;
  /** Each entry is an AND-group of course codes that together satisfy this option */
  paths: string[][];
  minCredits: number;
  notes?: string;
}

export interface SpecialtyAreaSpec {
  id: string;
  name: string;
  careerTags: string[];
  courses: string[];
}

export interface DegreeProgramCatalogSpec {
  programCode: string;
  universitySlug: string;
  universityName: string;
  campus: string;
  college: string;
  majorName: string;
  degreeType: string;
  catalogYear: string;
  sourceUrl: string;
  catalogNotes: string;
  thresholds: {
    totalDegreeCredits: number;
    majorCredits: number;
    minUmnCredits: number;
    minFinalUmnCredits: number;
    minUpperDivisionMajorCredits: number;
    maxSGradeCredits: number;
    minOverallGpa: number;
    minTechnicalGpa: number;
    minMajorGrade: string;
  };
  firstYearExperience: {
    id: string;
    name: string;
    courses: string[];
    exemptForTransfers: boolean;
    sourceUrl: string;
  };
  admissionRequirements: CourseAlternativeGroup[];
  foundationalMathScience: CourseAlternativeGroup[];
  requiredEeCourses: {
    id: string;
    name: string;
    requiredSlots: Array<{
      id: string;
      name: string;
      acceptedCodes: string[];
      credits: number;
    }>;
    totalCredits: number;
    sourceUrl: string;
  };
  technicalElectives: {
    id: string;
    name: string;
    totalCreditsMin: number;
    coreEeCreditsMin: number;
    coreEePrefixes: string[];
    coreEeCrossListedAllowed: string[];
    coreEeExcluded: string[];
    equivalentCoursePairs: Array<[string, string]>;
    seniorDesignCourse: string;
    seniorDesignCredits: number;
    labRequirement: {
      id: string;
      name: string;
      defaultMinCourses: number;
      honorsReducedMinCourses: number;
      honorsSequence: [string, string];
      approvedLabCourses: string[];
      sourceUrl: string;
    };
    breadthAndDepth: {
      id: string;
      name: string;
      requiredAreasCount: number;
      depthAreaMinCourses: number;
      totalCoursesRequired: number;
      dualListedCourses: string[];
      specialtyAreas: SpecialtyAreaSpec[];
      sourceUrl: string;
    };
    additionalElectives: {
      id: string;
      name: string;
      maxCreditsAllowed: number;
      busLawEntMaxCredits: number;
      busLawEntCourses: string[];
      coopPair: [string, string];
      honorsPair: [string, string];
      excludedCourses: string[];
      approvedCourses: string[];
      approvedWildcardPrefixes: string[];
      sourceUrl: string;
    };
    sourceUrl: string;
  };
  writingIntensive: {
    firstYearWritingCourses: string[];
    totalWiCoursesRequired: number;
    minUpperDivisionWi: number;
    maxLowerDivisionWi: number;
    upperDivMajorWiOptions: string[];
    doubleCountCourses: Record<string, number>;
    sourceUrl: string;
  };
  liberalEducation: {
    diversifiedCore: Array<{ id: string; name: string; defaultPlaceholderCode: string }>;
    designatedThemes: Array<{
      id: string;
      name: string;
      defaultPlaceholderCode: string;
      required?: boolean;
    }>;
    designatedThemesRequiredCount?: number;
    sourceUrl: string;
  };
}

const COURSDOG_PROGRAM_URL =
  "https://umtc.catalog.prod.coursedog.com/programs/026421707/requirements-5zPfg";
const LIB_ED_URL =
  "https://onestop.umn.edu/academics/undergraduate/lib-ed-requirements-overview/liberal-education-requirements";

export const UMN_TC_LIBERAL_EDUCATION_SPEC: DegreeProgramCatalogSpec["liberalEducation"] = {
  diversifiedCore: [
    { id: "le-bio", name: "Biological Sciences with Lab", defaultPlaceholderCode: "BIOL 1009" },
    { id: "le-phys", name: "Physical Sciences with Lab", defaultPlaceholderCode: "CHEM 1061" },
    { id: "le-hist", name: "Historical Perspectives", defaultPlaceholderCode: "HIST 1301" },
    { id: "le-soc", name: "Social Sciences", defaultPlaceholderCode: "ECON 1101" },
    { id: "le-arts", name: "Arts/Humanities", defaultPlaceholderCode: "ARTS 1001" },
    { id: "le-lit", name: "Literature", defaultPlaceholderCode: "ENGL 1001W" },
    { id: "le-math", name: "Mathematical Thinking", defaultPlaceholderCode: "MATH 1271" },
  ],
  designatedThemes: [
    {
      id: "le-rpj",
      name: "Race, Power, and Justice in the United States",
      defaultPlaceholderCode: "ARTS 1001",
      required: true,
    },
    { id: "le-env", name: "The Environment", defaultPlaceholderCode: "GEOG 1403" },
    { id: "le-gp", name: "Global Perspectives", defaultPlaceholderCode: "ECON 1101" },
    { id: "le-ts", name: "Technology and Society", defaultPlaceholderCode: "BBE 1002" },
    { id: "le-cle", name: "Civic Life and Ethics", defaultPlaceholderCode: "PHIL 1003W" },
  ],
  designatedThemesRequiredCount: 4,
  sourceUrl: LIB_ED_URL,
};

function buildUmnEeSpec(catalogYear: "Fall 2024" | "Fall 2025" | "Fall 2026"): DegreeProgramCatalogSpec {
  const isLegacy2024 = catalogYear === "Fall 2024";

  return {
    programCode: "026421707",
    universitySlug: "umn-tc",
    universityName: "University of Minnesota Twin Cities",
    campus: "Twin Cities",
    college: "College of Science and Engineering",
    majorName: "Electrical Engineering",
    degreeType: "B.E.E.",
    catalogYear,
    sourceUrl: COURSDOG_PROGRAM_URL,
    catalogNotes: isLegacy2024
      ? "Fall 2024 catalog year: accepts EE 3102 (2 cr) or transition sequence EE 3101 (1 cr) + EE 3951W (2 cr)."
      : `${catalogYear} official Coursedog requirements (026421707) aligned with CSE uAchieve APAS rules.`,
    thresholds: {
      totalDegreeCredits: 124,
      majorCredits: 104,
      minUmnCredits: 30,
      minFinalUmnCredits: 15,
      minUpperDivisionMajorCredits: 26,
      maxSGradeCredits: 20,
      minOverallGpa: 2.0,
      minTechnicalGpa: 2.0,
      minMajorGrade: "C-",
    },
    firstYearExperience: {
      id: "fye",
      name: "First-Year Experience (CSE 1001; EE 1001 encouraged)",
      courses: ["CSE 1001"],
      exemptForTransfers: true,
      sourceUrl: COURSDOG_PROGRAM_URL,
    },
    admissionRequirements: [
      {
        id: "adm-calc1",
        label: "Calculus I",
        paths: [["MATH 1371"], ["MATH 1271"], ["MATH 1571H"], ["MATH 1471"]],
        minCredits: 4,
      },
      {
        id: "adm-calc2",
        label: "Calculus II",
        paths: [["MATH 1372"], ["MATH 1272"], ["MATH 1572H"], ["MATH 1472"]],
        minCredits: 4,
      },
      {
        id: "adm-linalg",
        label: "Linear Algebra & Differential Equations",
        paths: [
          ["MATH 2373"],
          ["MATH 2243"],
          ["MATH 2574H"],
          ["MATH 1473", "MATH 2471"],
        ],
        minCredits: 4,
      },
      {
        id: "adm-phys1",
        label: "Physics I",
        paths: [["PHYS 1301W"], ["PHYS 1401V"], ["PHYS 1221"]],
        minCredits: 4,
      },
      {
        id: "adm-phys2",
        label: "Physics II",
        paths: [["PHYS 1302W"], ["PHYS 1402V"], ["PHYS 1222"]],
        minCredits: 4,
      },
      {
        id: "adm-prog",
        label: "Introductory Programming Course",
        paths: [["EE 1301"], ["CSCI 1113"], ["CSCI 1133"], ["CSCI 1133H"]],
        minCredits: 4,
        notes: "EE 1301 or CSCI 1113 strongly preferred (C/C++); CSCI 1133/1133H also accepted.",
      },
      {
        id: "adm-ee2015",
        label: "Lower Division Core ECE — Signals, Circuits, and Electronics",
        paths: [["EE 2015"]],
        minCredits: 4,
      },
      {
        id: "adm-ee2301",
        label: "Lower Division Core ECE — Intro to Digital System Design",
        paths: [["EE 2301"]],
        minCredits: 4,
      },
    ],
    foundationalMathScience: [
      {
        id: "found-multivar",
        label: "Multivariable Calculus",
        paths: [
          ["MATH 2374"],
          ["MATH 2263"],
          ["MATH 2573H"],
          ["MATH 2472", "MATH 2473"],
        ],
        minCredits: 4,
      },
      {
        id: "found-chem1",
        label: "Chemistry I",
        paths: [
          ["CHEM 1071", "CHEM 1065"],
          ["CHEM 1071H", "CHEM 1065"],
          ["CHEM 1061", "CHEM 1065"],
          ["CHEM 1081", "CHEM 1065"],
        ],
        minCredits: 4,
        notes: "CHEM 1071/1071H + CHEM 1065 preferred; CHEM 1061 or 1081 + CHEM 1065 accepted.",
      },
      {
        id: "found-phys3-chem2",
        label: "Physics III or Chemistry II",
        paths: [
          ["PHYS 2503"],
          ["PHYS 2503H"],
          ["CHEM 1072", "CHEM 1066"],
          ["CHEM 1072H", "CHEM 1066"],
          ["CHEM 1062", "CHEM 1066"],
          ["CHEM 1082", "CHEM 1086"],
        ],
        minCredits: 4,
      },
    ],
    requiredEeCourses: {
      id: "req-ee-core",
      name: "Required EE Courses",
      totalCredits: 26,
      sourceUrl: COURSDOG_PROGRAM_URL,
      requiredSlots: [
        { id: "req-ee2115", name: "Analog and Digital Electronics", acceptedCodes: ["EE 2115"], credits: 4 },
        { id: "req-ee2361", name: "Introduction to Microcontrollers", acceptedCodes: ["EE 2361"], credits: 4 },
        { id: "req-ee3015", name: "Signals & Systems", acceptedCodes: ["EE 3015"], credits: 3 },
        {
          id: "req-ee3101",
          name: "Signals, Circuits and Electronics Laboratory",
          acceptedCodes: isLegacy2024 ? ["EE 3101", "EE 3102"] : ["EE 3101", "EE 3102"],
          credits: 1,
        },
        { id: "req-ee3115", name: "Analog Electronics", acceptedCodes: ["EE 3115"], credits: 3 },
        { id: "req-ee3161", name: "Semiconductor Devices", acceptedCodes: ["EE 3161"], credits: 3 },
        {
          id: "req-ee3025",
          name: "Statistical Methods in Electrical & Computer Engineering",
          acceptedCodes: ["EE 3025"],
          credits: 3,
        },
        {
          id: "req-ee3601",
          name: "Transmission Lines, Fields, & Waves",
          acceptedCodes: ["EE 3601"],
          credits: 3,
        },
        {
          id: "req-ee3951w",
          name: "Junior Design Project",
          acceptedCodes: ["EE 3951W"],
          credits: 2,
        },
      ],
    },
    technicalElectives: {
      id: "tech-elective-program",
      name: "Electrical Engineering Technical Elective Program",
      totalCreditsMin: 34,
      coreEeCreditsMin: 22,
      coreEePrefixes: ["EE 4", "EE 5"],
      coreEeCrossListedAllowed: ["CSCI 4203", "CSCI 5204"],
      coreEeExcluded: ["EE 4981H", "EE 4982V"],
      equivalentCoursePairs: [
        ["EE 4521", "EE 5521"],
        ["EE 4363", "CSCI 4203"],
        ["EE 5364", "CSCI 5204"],
        ["EE 4607", "EE 5607"],
        ["EE 4616", "EE 5616"],
        ["EE 4161", "EE 4161W"],
      ],
      seniorDesignCourse: "EE 4951W",
      seniorDesignCredits: 4,
      sourceUrl: COURSDOG_PROGRAM_URL,
      labRequirement: {
        id: "tech-labs",
        name: "EE Laboratory Requirement",
        defaultMinCourses: 2,
        honorsReducedMinCourses: 1,
        honorsSequence: ["EE 4981H", "EE 4982V"],
        approvedLabCourses: [
          "EE 4111",
          "EE 4163",
          "EE 4235",
          "EE 4237",
          "EE 4301",
          "EE 4341",
          "EE 4505",
          "EE 4545",
          "EE 4703",
          "EE 4722",
          "EE 4743",
          "EE 4930",
          "EE 5141",
          "EE 5173",
          "EE 5327",
          "EE 5373",
          "EE 5545",
          "EE 5613",
          "EE 5622",
          "EE 5707",
          "EE 5811",
        ],
        sourceUrl: COURSDOG_PROGRAM_URL,
      },
      breadthAndDepth: {
        id: "tech-breadth-depth",
        name: "Breadth and Depth Requirements (Technical Specialty Areas)",
        requiredAreasCount: 4,
        depthAreaMinCourses: 2,
        totalCoursesRequired: 5,
        dualListedCourses: ["EE 4161W", "EE 5271", "EE 5649", "EE 5811"],
        sourceUrl: COURSDOG_PROGRAM_URL,
        specialtyAreas: [
          {
            id: "area-comm-sig-bio",
            name: "Communications, Signal Processing, and Biomedical",
            careerTags: ["signal-processing-ml", "biomedical"],
            courses: [
              "EE 4501",
              "EE 4521",
              "EE 4541",
              "EE 4940",
              "EE 5271",
              "EE 5501",
              "EE 5505",
              "EE 5521",
              "EE 5531",
              "EE 5542",
              "EE 5545",
              "EE 5549",
              "EE 5561",
              "EE 5571",
              "EE 5581",
              "EE 5585",
              "EE 5811",
            ],
          },
          {
            id: "area-controls",
            name: "Controls",
            careerTags: ["controls-robotics"],
            courses: [
              "EE 4231",
              "EE 4233",
              "EE 5231",
              "EE 5235",
              "EE 5239",
              "EE 5241",
              "EE 5251",
              "EE 5271",
            ],
          },
          {
            id: "area-digital-arch",
            name: "Digital Systems and Computer Architecture",
            careerTags: ["embedded-systems", "vlsi-chip-design"],
            courses: [
              "EE 4301",
              "EE 4341",
              "EE 4363",
              "CSCI 4203",
              "EE 4389W",
              "EE 5340",
              "EE 5351",
              "EE 5355",
              "EE 5364",
              "CSCI 5204",
              "EE 5371",
              "EE 5393",
            ],
          },
          {
            id: "area-vlsi-cad",
            name: "VLSI and CAD",
            careerTags: ["vlsi-chip-design", "embedded-systems"],
            courses: [
              "EE 5301",
              "EE 5302",
              "EE 5323",
              "EE 5324",
              "EE 5327",
              "EE 5329",
              "EE 5333",
              "EE 5334",
            ],
          },
          {
            id: "area-electronics-semi",
            name: "Electronics, Microelectronics, and Semiconductor Devices",
            careerTags: ["semiconductors-devices", "vlsi-chip-design"],
            courses: [
              "EE 4111",
              "EE 4161W",
              "EE 5121",
              "EE 5141",
              "EE 5163",
              "EE 5164",
              "EE 5171",
              "EE 5181",
              "EE 5649",
              "EE 5657",
            ],
          },
          {
            id: "area-power-energy",
            name: "Power and Energy",
            careerTags: ["power-energy"],
            courses: [
              "EE 4161W",
              "EE 4701",
              "EE 4721",
              "EE 4741",
              "EE 5705",
              "EE 5721",
              "EE 5741",
              "EE 5745",
            ],
          },
          {
            id: "area-mag-optics-rf",
            name: "Magnetics, Optics, and RF",
            careerTags: ["rf-optics-photonics", "semiconductors-devices", "biomedical"],
            courses: [
              "EE 4607",
              "EE 5607",
              "EE 4616",
              "EE 5616",
              "EE 4623",
              "EE 5601",
              "EE 5602",
              "EE 5621",
              "EE 5624",
              "EE 5627",
              "EE 5640",
              "EE 5649",
              "EE 5653",
              "EE 5655",
              "EE 5670",
              "EE 5811",
            ],
          },
        ],
      },
      additionalElectives: {
        id: "tech-additional",
        name: "Additional Approved Technical Electives",
        maxCreditsAllowed: 12,
        busLawEntMaxCredits: 4,
        busLawEntCourses: ["BLAW 3061", "BLAW 3062", "MGMT 3001", "MGMT 4085", "MDI 5101", "MOT 4001"],
        coopPair: ["CSE 4896", "CSE 4996"],
        honorsPair: ["EE 4981H", "EE 4982V"],
        excludedCourses: ["CSCI 4921"],
        approvedCourses: [
          "AEM 2011",
          "AEM 2012",
          "AEM 2021",
          "AEM 3031",
          "AEM 4601",
          "AST 2001",
          "BBE 3013",
          "BBE 5401",
          "BIOC 3021",
          "BMEN 5101",
          "BMEN 5111",
          "BMEN 5151",
          "BMEN 5411",
          "BMEN 5421",
          "CEGE 3501",
          "CEGE 3502",
          "CHEM 2301",
          "CHEM 2331H",
          "CHEM 2302",
          "CHEM 2332H",
          "CHEM 2311",
          "CHEM 2312H",
          "CHEM 4501",
          "CHEM 4502",
          "CSCI 3081W",
          "GCC 3011",
          "IE 5111",
          "IE 5113",
          "IE 5441",
          "IE 5511",
          "IE 5522",
          "IE 5531",
          "IE 5541",
          "IE 5551",
          "IE 5553",
          "INET 4021",
          "MATH 3283W",
          "MATS 3011",
          "MATS 3012",
          "MATS 3013",
          "MATS 3851W",
          "MATS 4312",
          "ME 3324",
          "ME 3331",
          "ME 3332",
          "ME 3333",
          "PHSL 4061",
          "PHYS 2601",
          "PHYS 4101",
          "PHYS 4201",
          "STAT 5101",
          "STAT 5102",
        ],
        approvedWildcardPrefixes: ["CSCI 4", "CSCI 5", "MATH 4", "MATH 5"],
        sourceUrl: COURSDOG_PROGRAM_URL,
      },
    },
    writingIntensive: {
      firstYearWritingCourses: ["WRIT 1301", "WRIT 1401"],
      totalWiCoursesRequired: 4,
      minUpperDivisionWi: 2,
      maxLowerDivisionWi: 2,
      upperDivMajorWiOptions: ["EE 3951W", "EE 4951W", "EE 4389W"],
      doubleCountCourses: {
        "WRIT 3562W": 2,
      },
      sourceUrl: LIB_ED_URL,
    },
    liberalEducation: UMN_TC_LIBERAL_EDUCATION_SPEC,
  };
}

export const UMN_EE_CATALOG_VERSIONS: Record<string, DegreeProgramCatalogSpec> = {
  "Fall 2024": buildUmnEeSpec("Fall 2024"),
  "Fall 2025": buildUmnEeSpec("Fall 2025"),
  "Fall 2026": buildUmnEeSpec("Fall 2026"),
};

export function getDegreeProgramSpec(catalogYear?: string | null): DegreeProgramCatalogSpec {
  if (catalogYear) {
    const normalized = catalogYear.trim();
    if (UMN_EE_CATALOG_VERSIONS[normalized]) {
      return UMN_EE_CATALOG_VERSIONS[normalized];
    }
    if (normalized.includes("2024")) return UMN_EE_CATALOG_VERSIONS["Fall 2024"];
    if (normalized.includes("2026") || normalized.includes("2027")) {
      return UMN_EE_CATALOG_VERSIONS["Fall 2026"];
    }
  }
  return UMN_EE_CATALOG_VERSIONS["Fall 2025"];
}
