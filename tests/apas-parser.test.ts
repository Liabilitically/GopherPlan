import { describe, expect, it } from "vitest";
import { parseApasPages, expandUachieveCourseList, normalizeApasTerm } from "@/lib/apas/parser";
import { redactApasText } from "@/lib/apas/redactor";
import { extractPdfPages } from "@/lib/apas/pdf-extractor";
import { SANITIZED_UMN_EE_APAS_PAGES } from "./fixtures/sanitized-umn-ee-apas";

describe("APAS PII redactor", () => {
  it("strips student names, student IDs, advisors, and JobQueueRun session tokens", () => {
    const sample = [
      "Doe, Jane",
      "Electrical Engineering BEE",
      "12/06/2026 04:38 PM 1026400217 Fall 2025 9998887 Spr 2029",
      "ADVISOR: Sample Advisor",
      "https://umn.uachieve.com/selfservice/audit/read.html?id=JobQueueRun!!!!12345=",
    ].join("\n");

    const { redactedText, redactionCount } = redactApasText(sample);
    expect(redactionCount).toBeGreaterThanOrEqual(4);
    expect(redactedText).not.toContain("Doe, Jane");
    expect(redactedText).not.toContain("9998887");
    expect(redactedText).not.toContain("Sample Advisor");
    expect(redactedText).not.toContain("JobQueueRun!!!!12345");
  });
});

describe("APAS term & list utilities", () => {
  it("normalizes uAchieve terms accurately", () => {
    expect(normalizeApasTerm("SP23")).toBe("Spring 2023");
    expect(normalizeApasTerm("F 24")).toBe("Fall 2024");
    expect(normalizeApasTerm("Spr 2029")).toBe("Spring 2029");
    expect(normalizeApasTerm("SU25")).toBe("Summer 2025");
  });

  it("expands comma-delimited uAchieve Select from lists", () => {
    const expanded = expandUachieveCourseList(
      "1EE 4111,4163,4235, 1CSCI 4203,5204",
    );
    expect(expanded).toEqual([
      "EE 4111",
      "EE 4163",
      "EE 4235",
      "CSCI 4203",
      "CSCI 5204",
    ]);
  });
});

describe("APAS multi-page parser against sanitized 11-page real UMN EE report", () => {
  const audit = parseApasPages(SANITIZED_UMN_EE_APAS_PAGES);

  it("extracts program metadata and GPAs accurately", () => {
    expect(audit.page_count).toBe(11);
    expect(audit.student_program).toBe("Electrical Engineering B.E.E.");
    expect(audit.program_code).toBe("1026400217");
    expect(audit.catalog_year).toBe("Fall 2025");
    expect(audit.expected_grad_term).toBe("Spring 2029");
    expect(audit.overall_gpa).toBe(3.923);
    expect(audit.technical_gpa).toBe(3.871);
    expect(audit.major_gpa).toBe(3.867);
  });

  it("matches exact APAS completed (116.00) and in-progress (33.00) credit totals without double counting", () => {
    expect(audit.total_credits_completed).toBe(116);
    expect(audit.total_credits_in_progress).toBe(33);
    expect(audit.total_credits_required).toBe(124);
    expect(audit.consistency.credits_match).toBe(true);
    expect(audit.consistency.is_scanned_or_unreadable).toBe(false);
  });

  it("deduplicates repeated courses across sections while tracking applied requirements", () => {
    const ee2015Matches = audit.completed_courses.filter((c) => c.course_code === "EE 2015");
    expect(ee2015Matches).toHaveLength(1);
    expect(ee2015Matches[0].grade).toBe("A");
    expect(ee2015Matches[0].applied_requirements.length).toBeGreaterThanOrEqual(2);

    const apChemMatches = audit.completed_courses.filter((c) => c.course_code === "CHEM 1061");
    expect(apChemMatches).toHaveLength(1);
    expect(apChemMatches[0].credit_source).toBe("ap_exam");
    expect(apChemMatches[0].grade).toBe("T5");
  });

  it("separates IP and FT courses into in_progress_courses without inventing grades", () => {
    expect(audit.in_progress_courses).toHaveLength(12);
    const ee3015 = audit.in_progress_courses.find((c) => c.course_code === "EE 3015");
    const ee4341 = audit.in_progress_courses.find((c) => c.course_code === "EE 4341");
    expect(ee3015).toBeDefined();
    expect(ee3015?.grade).toBeNull();
    expect(ee3015?.term).toBe("Fall 2026");
    expect(ee4341).toBeDefined();
    expect(ee4341?.grade).toBeNull();
    expect(ee4341?.term).toBe("Spring 2027");
  });

  it("never mistakes 'Select from:' or 'Not from:' elective options for completed courses", () => {
    const allTakenCodes = new Set(
      [...audit.completed_courses, ...audit.in_progress_courses].map((c) => c.course_code),
    );
    expect(allTakenCodes.has("EE 3601")).toBe(false);
    expect(allTakenCodes.has("EE 4951W")).toBe(false);
    expect(allTakenCodes.has("EE 4231")).toBe(false);
    expect(allTakenCodes.has("EE 4111")).toBe(false);
    expect(allTakenCodes.has("CSCI 4921")).toBe(false);
  });

  it("identifies incomplete requirements and supporting source pages", () => {
    expect(audit.incomplete_requirements.length).toBeGreaterThan(0);
    const ee3601Req = audit.incomplete_requirements.find((r) =>
      r.select_from.includes("EE 3601"),
    );
    expect(ee3601Req).toBeDefined();
    expect(ee3601Req?.source_page).toBe(7);

    const srDesignReq = audit.incomplete_requirements.find((r) =>
      r.select_from.includes("EE 4951W"),
    );
    expect(srDesignReq).toBeDefined();
    expect(srDesignReq?.source_page).toBe(7);
  });
});

describe("APAS edge cases & PDF.js extractor", () => {
  it("flags scanned or empty documents appropriately", () => {
    const scannedAudit = parseApasPages([
      { pageNumber: 1, text: "", lines: [], charCount: 0 },
      { pageNumber: 2, text: "   ", lines: [], charCount: 3 },
    ]);
    expect(scannedAudit.consistency.is_scanned_or_unreadable).toBe(true);
    expect(scannedAudit.warnings.some((w) => w.code === "UNREADABLE_OR_SCANNED_PDF")).toBe(true);
  });

  it("flags withdrawn/failed courses and mismatched totals for manual review", () => {
    const weirdAudit = parseApasPages([
      {
        pageNumber: 1,
        charCount: 300,
        lines: [],
        text: `Electrical Engineering BEE
Minimum Degree Credits
Earned: 10.00 credits
In progress: 0.00 credits
Term Course Credit Grade Title
F 25 1EE 2015 4.0 A Signals Circuits & Electronics
SP26 1EE 2115 4.0 W Analog and Digital Electronics`,
      },
    ]);
    expect(weirdAudit.completed_courses).toHaveLength(1);
    expect(weirdAudit.flagged_courses).toHaveLength(1);
    expect(weirdAudit.flagged_courses[0].course_code).toBe("EE 2115");
    expect(weirdAudit.consistency.credits_match).toBe(false);
    expect(
      weirdAudit.warnings.some((w) => w.code === "COMPLETED_CREDITS_MISMATCH"),
    ).toBe(true);
  });

  it("preserves unknown or unrecognized course codes without discarding them", () => {
    const unknownAudit = parseApasPages([
      {
        pageNumber: 1,
        charCount: 250,
        lines: [],
        text: `Electrical Engineering BEE
Minimum Degree Credits
Earned: 3.00 credits
In progress: 0.00 credits
Term Course Credit Grade Title
SP25 1UNKN2345 3.0 A Unrecognized Transfer Seminar`,
      },
    ]);
    expect(unknownAudit.completed_courses).toHaveLength(1);
    expect(unknownAudit.completed_courses[0].course_code).toBe("UNKN 2345");
    expect(unknownAudit.completed_courses[0].credits).toBe(3);
    expect(unknownAudit.consistency.credits_match).toBe(true);
  });

  it("parses AP Computer Science Principles under same-line Designated Theme headings without keeping negative WI tags", () => {
    const apCspAudit = parseApasPages([
      {
        pageNumber: 1,
        charCount: 500,
        lines: [],
        text: `Electrical Engineering BEE
Minimum Degree Credits
Earned: 4.00 credits
In progress: 0.00 credits
Liberal Education Requirements
Transfer Courses That Do Not Count as Writing Intensive
SP24 1CSCI1001 4.0 T4 AP COMPUTER SCIENCE PRINCIPLES
AP EXAM: CSCIP
Designated Themes
4) Technology and Society
SP24 1CSCI1001 4.0 T4 AP COMPUTER SCIENCE PRINCIPLES`,
      },
    ]);

    expect(apCspAudit.completed_courses).toHaveLength(1);
    const apCsp = apCspAudit.completed_courses[0];
    expect(apCsp.course_code).toBe("CSCI 1001");
    expect(apCsp.credit_source).toBe("ap_exam");
    expect(
      apCsp.applied_requirements.some((r) => /does not count as writing intensive/i.test(r)),
    ).toBe(false);
    expect(
      apCsp.applied_requirements.some((r) => /technology and society/i.test(r)),
    ).toBe(true);
  });

  it("extracts text via pdfjs-dist from a valid multi-page PDF byte stream", async () => {
    // Construct a minimal valid PDF 1.4 with real text stream
    const streamContent = "BT /F1 12 Tf 72 720 Td (F 25 1EE 2015 4.0 A Signals Circuits & Electronics) Tj ET";
    const objects = [
      "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
      "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
      "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
      `4 0 obj << /Length ${streamContent.length} >> stream\n${streamContent}\nendstream\nendobj\n`,
      "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ];
    let pdf = "%PDF-1.4\n";
    const offsets: number[] = [];
    for (const obj of objects) {
      offsets.push(Buffer.byteLength(pdf, "utf8"));
      pdf += obj;
    }
    const xrefPos = Buffer.byteLength(pdf, "utf8");
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) {
      pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

    const extracted = await extractPdfPages(Buffer.from(pdf, "utf8"));
    expect(extracted.pageCount).toBe(1);
    expect(extracted.pages[0].text).toContain("1EE 2015");
    const audit = parseApasPages(extracted.pages);
    expect(audit.completed_courses.some((c) => c.course_code === "EE 2015")).toBe(true);
  });
});
