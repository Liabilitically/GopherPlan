import { jsPDF } from "jspdf";
import { getSummerOfferingStatus } from "@/lib/catalog";
import type { GeneratedGraduationPlan } from "@/lib/planner/solver";

/**
 * Generates and downloads a formatted letter-size PDF document of the
 * student's semester-by-semester graduation plan without needing the print dialog.
 */
export function downloadGraduationPlanPdf(plan: GeneratedGraduationPlan): void {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 42;
  const maxContentWidth = pageWidth - marginX * 2;
  let y = 46;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 46;
    }
  };

  // Document Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(24, 24, 27);
  doc.text("GopherPlan — Graduation Plan", marginX, y);
  y += 18;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(82, 82, 91);
  const programHeader = plan.secondaryPostPlanEvaluation
    ? `${plan.postPlanEvaluation.programName} + ${plan.secondaryPostPlanEvaluation.programName}`
    : plan.postPlanEvaluation.programName;
  doc.text(
    `${programHeader} (UMN Twin Cities) · Catalog: ${plan.catalogYear}`,
    marginX,
    y,
  );
  y += 14;

  const majorTotal =
    plan.postPlanEvaluation.majorCredits.earned +
    plan.postPlanEvaluation.majorCredits.inProgress;
  const degreeTotal =
    plan.postPlanEvaluation.totalDegreeCredits.earned +
    plan.postPlanEvaluation.totalDegreeCredits.inProgress;
  const secMajorSummary = plan.secondaryPostPlanEvaluation
    ? `, ${
        plan.secondaryPostPlanEvaluation.majorCredits.earned +
        plan.secondaryPostPlanEvaluation.majorCredits.inProgress
      }/${plan.secondaryPostPlanEvaluation.majorCredits.required} Major 2`
    : "";
  const reqDegreeCredits = Math.max(
    plan.postPlanEvaluation.totalDegreeCredits.required,
    plan.secondaryPostPlanEvaluation?.totalDegreeCredits.required ?? 0,
  );

  doc.text(
    `Target Graduation: ${plan.targetGradTerm} · Credit Cap: ${plan.maxCreditsPerSemester} cr/sem · Planned: ${plan.totalPlannedCredits} cr · Post-Plan Totals: ${majorTotal}/${plan.postPlanEvaluation.majorCredits.required} Major${secMajorSummary}, ${degreeTotal}/${reqDegreeCredits} Degree`,
    marginX,
    y,
  );
  y += 16;

  // Advisor >20 credits notice
  const overloadTerms = plan.semesters.filter((s) => s.totalCredits > 20);
  if (overloadTerms.length > 0 || plan.maxCreditsPerSemester > 20) {
    ensureSpace(34);
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(217, 119, 6);
    doc.roundedRect(marginX, y, maxContentWidth, 26, 3, 3, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(146, 64, 14);
    const termsText =
      overloadTerms.length > 0
        ? ` (${overloadTerms.map((s) => `${s.term}: ${s.totalCredits} cr`).join(", ")})`
        : "";
    doc.text(
      `Advisor Notice: Consult your academic counselor before taking over 20 credits${termsText}.`,
      marginX + 8,
      y + 16,
    );
    y += 34;
  }

  // Semesters (omit empty Summer rows from PDF export to keep schedule concise)
  const exportSemesters = plan.semesters.filter(
    (s) => s.season !== "Summer" || s.courses.length > 0,
  );

  for (const sem of exportSemesters) {
    ensureSpace(56);
    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(228, 228, 231);
    doc.roundedRect(marginX, y, maxContentWidth, 22, 3, 3, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(24, 24, 27);
    doc.text(sem.term, marginX + 8, y + 15);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(82, 82, 91);
    const loadLabel = `${sem.courses.length} course${sem.courses.length === 1 ? "" : "s"} · ${sem.totalCredits} / ${plan.maxCreditsPerSemester} cr`;
    doc.text(loadLabel, pageWidth - marginX - 8, y + 15, { align: "right" });
    y += 28;

    if (sem.courses.length === 0) {
      doc.setFontSize(8.5);
      doc.setTextColor(113, 113, 122);
      doc.text("No courses scheduled this semester.", marginX + 8, y + 8);
      y += 18;
      continue;
    }

    for (const c of sem.courses) {
      const statusTags: string[] = [];
      if (c.alreadyEnrolled) statusTags.push("Enrolled (APAS)");
      else if (c.locked) statusTags.push("Locked");
      if (sem.season === "Summer" && getSummerOfferingStatus(c.courseCode) === "unverified_summer") {
        statusTags.push("Verify Summer offering in MyU");
      }
      if (!c.prerequisitesMet) {
        statusTags.push("Check prerequisites");
      }

      const reqText = c.satisfiesRequirements.join(", ");
      const metaLine = [reqText, statusTags.join(" · ")].filter(Boolean).join(" — ");
      const wrappedMeta = doc.splitTextToSize(metaLine, maxContentWidth - 20) as string[];
      const blockHeight = 16 + wrappedMeta.length * 10 + 6;
      ensureSpace(blockHeight);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(24, 24, 27);
      doc.text(`${c.courseCode} — ${c.title}`, marginX + 8, y + 10);

      doc.setFont("helvetica", "normal");
      doc.text(`${c.credits} cr`, pageWidth - marginX - 8, y + 10, { align: "right" });

      if (wrappedMeta.length > 0) {
        doc.setFontSize(8);
        doc.setTextColor(82, 82, 91);
        doc.text(wrappedMeta, marginX + 8, y + 21);
      }

      y += blockHeight;
      doc.setDrawColor(244, 244, 245);
      doc.line(marginX + 6, y - 3, pageWidth - marginX - 6, y - 3);
    }

    y += 8;
  }

  const filename = `gopherplan-${plan.targetGradTerm.replace(/\s+/g, "-")}.pdf`;
  doc.save(filename);
}
