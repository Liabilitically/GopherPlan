"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileText,
  AlertTriangle,
  ArrowRight,
} from "lucide-react";
import type { ParsedApasAudit } from "@/lib/apas/schema";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { InfoTip } from "@/components/ui/info-tip";
import { cn } from "@/lib/utils";

export function ApasUploadWorkspace({
  supabaseConfigured,
}: {
  supabaseConfigured: boolean;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewAudit, setReviewAudit] = useState<ParsedApasAudit | null>(null);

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
    setReviewAudit(null);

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

      const audit = json.audit as ParsedApasAudit;
      if (audit.flagged_courses.length === 0 && audit.warnings.length === 0) {
        router.push("/plan");
        router.refresh();
        return;
      }

      setReviewAudit(audit);
    } catch {
      setError("Network error while processing your APAS PDF.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50/50">
          <CardTitle className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
            Upload APAS PDF
          </CardTitle>
          <div className="flex items-center gap-1.5 text-xs text-zinc-500">
            <span>How to export APAS PDF</span>
            <InfoTip label="How to export a clean APAS PDF from MyU" title="Exporting APAS from MyU">
              <p>
                Open your APAS report in MyU &rarr; click{" "}
                <strong className="text-zinc-900">Open All Sections</strong> &rarr; print or save as
                PDF (printer-friendly text PDF, not a screenshot).
              </p>
            </InfoTip>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 pt-6">
          <form onSubmit={handleUpload} className="space-y-5">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              className="rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50/50 p-9 text-center space-y-3 transition-colors hover:border-zinc-300 hover:bg-zinc-50"
            >
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#6d001f]/10 text-[#6d001f]">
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
                      <FileText className="h-3.5 w-3.5 text-[#6d001f]" aria-hidden="true" />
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

            <div className="flex justify-end pt-1">
              <Button type="submit" disabled={uploading || !supabaseConfigured}>
                <span>{uploading ? "Analyzing APAS & Building Plan..." : "Parse APAS & Build Plan"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {reviewAudit ? (
        <Alert variant="warning" className="p-5 space-y-3">
          <div className="flex items-start gap-2.5 text-[#7c3e08]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="font-editorial text-lg font-semibold">
                {reviewAudit.flagged_courses.length > 0
                  ? `${reviewAudit.flagged_courses.length} course(s) need quick review`
                  : "APAS parsed with notices"}
              </h2>
              {reviewAudit.warnings.length > 0 ? (
                <ul className="space-y-1 text-xs list-disc ps-4">
                  {reviewAudit.warnings.map((w, idx) => (
                    <li key={`${w.code}-${idx}`}>{w.message}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <Link href="/courses?filter=needs_review" className={buttonVariants({ variant: "default", size: "sm" })}>
              Review in My Courses
            </Link>
            <Link href="/plan" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Continue to Graduation Plan
            </Link>
          </div>
        </Alert>
      ) : null}
    </div>
  );
}
