"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { ParsedApasAudit } from "@/lib/apas/schema";
import type { DegreeEvaluationResult } from "@/lib/degree-engine/evaluator";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import { cn } from "@/lib/utils";

export function ApasUploadWorkspace({
  supabaseConfigured,
  latestReportSummary,
}: {
  supabaseConfigured: boolean;
  latestReportSummary?: {
    fileName: string;
    uploadedAt: string;
    program: string | null;
    catalogYear: string | null;
    earnedCredits: number;
    inProgressCredits: number;
    status: string;
  } | null;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    audit: ParsedApasAudit;
    evaluation: DegreeEvaluationResult;
  } | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setError(null);
    setSelectedFile(f);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0] ?? null;
    if (f) {
      setError(null);
      setSelectedFile(f);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError("Select your APAS PDF file before uploading.");
      fileInputRef.current?.focus();
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/apas/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();

      if (!res.ok) {
        setError(json.error ?? "Failed to parse APAS report.");
        setUploading(false);
        return;
      }

      setResult({
        audit: json.audit,
        evaluation: json.evaluation,
      });
    } catch {
      setError("Network error while processing your APAS PDF.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-zinc-200 bg-zinc-50/50 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="brand">Degree Audit Import</Badge>
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <span>How to export APAS PDF</span>
              <InfoTip label="How to export a clean APAS PDF from MyU" title="Exporting APAS from MyU">
                <p>
                  Open your APAS report in MyU &rarr; click{" "}
                  <strong className="text-zinc-900">Open All Sections</strong> &rarr; print or save
                  as PDF (printer-friendly text PDF, not a screenshot).
                </p>
              </InfoTip>
            </div>
          </div>
          <CardTitle className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
            Upload your APAS degree audit PDF
          </CardTitle>
          <CardDescription className="max-w-[66ch]">
            We&apos;ll extract your completed, in-progress, and remaining degree requirements automatically.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 pt-6">
          <form onSubmit={handleUpload} className="space-y-5">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              className="rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50/50 p-9 text-center space-y-3 transition-colors hover:border-zinc-300 hover:bg-zinc-50"
            >
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#7a0019]/10 text-[#7a0019]">
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="gp-file-picker relative flex flex-col items-center gap-1.5">
                <label
                  htmlFor="apas-pdf-input"
                  className={cn(
                    "gp-file-trigger cursor-pointer select-none",
                    buttonVariants({ variant: "default" }),
                  )}
                >
                  <span>Choose APAS PDF File</span>
                </label>
                <input
                  ref={fileInputRef}
                  id="apas-pdf-input"
                  name="file"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleFileChange}
                  className="visually-hidden pointer-events-none opacity-0"
                />
                <p className="text-xs text-zinc-500 pt-1">
                  {selectedFile ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-950">
                      <FileText className="h-3.5 w-3.5 text-[#7a0019]" aria-hidden="true" />
                      {selectedFile.name} ({Math.round(selectedFile.size / 1024)} KB)
                    </span>
                  ) : (
                    "or drag and drop a .pdf file here (max 15 MB)"
                  )}
                </p>
              </div>
            </div>

            {error ? (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                <ShieldCheck className="h-4 w-4 text-[#354e1d]" aria-hidden="true" />
                <span>Private deterministic server parsing (RLS protected)</span>
                <InfoTip label="Privacy and redaction details" title="Local Deterministic Parsing & Privacy">
                  <p>
                    Your PDF is parsed deterministically on the Gradpath server without external AI
                    APIs. Student names, IDs, advisors, and queue IDs are stripped automatically before
                    storing course records.
                  </p>
                </InfoTip>
              </div>

              <Button type="submit" disabled={uploading || !supabaseConfigured}>
                <span>{uploading ? "Analyzing APAS & Generating Plan..." : "Parse APAS & Build Plan"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {result ? (
        <Card className="border-[#8cb369]/70">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 border-b border-zinc-200 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[#354e1d]" aria-hidden="true" />
                <CardTitle id="parse-verification-heading" className="font-editorial text-xl">
                  APAS Audit Extracted &amp; Plan Generated
                </CardTitle>
              </div>
              <CardDescription className="text-xs">
                {result.audit.page_count} pages processed &middot;{" "}
                <strong className="text-zinc-950">
                  {result.audit.student_program ?? "Electrical Engineering B.E.E."}
                </strong>{" "}
                ({result.audit.catalog_year ?? "Fall 2025"})
              </CardDescription>
            </div>
            <StatusBadge
              status={
                result.audit.flagged_courses.length > 0 || !result.audit.consistency.credits_match
                  ? "needs_review"
                  : "complete"
              }
              customLabel={
                result.audit.consistency.credits_match
                  ? "Credit Totals Verified"
                  : "Check Flagged Totals"
              }
            />
          </CardHeader>

          <CardContent className="space-y-5 pt-5">
            <dl className="grid gap-3 sm:grid-cols-4 text-sm">
              <div className="rounded-lg border border-[#8cb369]/65 bg-[#8cb369]/15 p-3">
                <dt className="text-xs font-medium text-[#354e1d]">Completed Courses</dt>
                <dd className="font-code text-lg font-semibold text-zinc-950 mt-0.5">
                  {result.audit.completed_courses.length} ({result.audit.total_credits_completed} cr)
                </dd>
              </div>
              <div className="rounded-lg border border-[#5b8e7d]/55 bg-[#5b8e7d]/14 p-3">
                <dt className="text-xs font-medium text-[#24473c]">In Progress / Enrolled</dt>
                <dd className="font-code text-lg font-semibold text-zinc-950 mt-0.5">
                  {result.audit.in_progress_courses.length} ({result.audit.total_credits_in_progress} cr)
                </dd>
              </div>
              <div className="rounded-lg border border-[#bc4b51]/50 bg-[#bc4b51]/12 p-3">
                <dt className="text-xs font-medium text-[#872429]">Remaining Major Credits</dt>
                <dd className="font-code text-lg font-semibold text-zinc-950 mt-0.5">
                  {result.evaluation.majorCredits.remaining} cr
                </dd>
              </div>
              <div className="rounded-lg border border-[#f4a259]/75 bg-[#f4a259]/18 p-3">
                <dt className="text-xs font-medium text-[#7c3e08]">Items Needing Review</dt>
                <dd className="font-code text-lg font-semibold text-zinc-950 mt-0.5">
                  {result.audit.flagged_courses.length}
                </dd>
              </div>
            </dl>

            {result.audit.warnings.length > 0 ? (
              <Alert variant="warning">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription className="space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider">
                    Parser Diagnostics
                  </h3>
                  <ul className="space-y-1 text-xs list-disc ps-4">
                    {result.audit.warnings.map((w, idx) => (
                      <li key={`${w.code}-${idx}`}>{w.message}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap gap-3 pt-1">
              <Link href="/plan" className={buttonVariants({ variant: "default" })}>
                <span>Open Graduation Plan</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/requirements" className={buttonVariants({ variant: "outline" })}>
                Inspect Degree Requirements
              </Link>
              <Link href="/courses" className={buttonVariants({ variant: "outline" })}>
                Verify Parsed Courses
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : latestReportSummary ? (
        <Card>
          <CardContent className="p-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial text-lg font-semibold text-zinc-950">
                Most Recent Uploaded Audit
              </h2>
              <StatusBadge
                status={latestReportSummary.status === "needs_review" ? "needs_review" : "complete"}
                customLabel={latestReportSummary.status === "needs_review" ? "Needs Review" : "Processed"}
              />
            </div>
            <p className="text-xs text-zinc-600">
              File: <span className="font-code text-zinc-900">{latestReportSummary.fileName}</span> &middot;{" "}
              {latestReportSummary.program ?? "Electrical Engineering B.E.E."} ({latestReportSummary.catalogYear ?? "Fall 2025"}) &middot;{" "}
              {latestReportSummary.earnedCredits} earned cr + {latestReportSummary.inProgressCredits} in-progress cr
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
