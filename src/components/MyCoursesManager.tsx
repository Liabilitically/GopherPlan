"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { Plus, Pencil, Trash2, Check, AlertTriangle, Search } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { getApprovedRequirementTagsForCourse, normalizeCourseCode } from "@/lib/catalog";
import { DEFAULT_PROGRAM_CODE } from "@/data/cse-majors";
import {
  getApprovedRequirementTagsForProgram,
  getCombinedRequirementTagsForPrograms,
} from "@/data/cse-program-specs";
import type { StudentCourseRecord } from "@/lib/student/session";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

type FilterTab = "all" | "completed" | "in_progress" | "transfer" | "needs_review";

export function MyCoursesManager({
  initialCourses,
  initialFilter = "all",
  supabaseConfigured,
  defaultTerm = "Fall 2026",
  unappliedMajorReasons = {},
  programCode = DEFAULT_PROGRAM_CODE,
  subplanId = null,
  secondaryProgramCode = null,
  secondarySubplanId = null,
}: {
  initialCourses: StudentCourseRecord[];
  initialFilter?: FilterTab;
  supabaseConfigured: boolean;
  defaultTerm?: string;
  unappliedMajorReasons?: Record<string, string>;
  programCode?: string;
  subplanId?: string | null;
  secondaryProgramCode?: string | null;
  secondarySubplanId?: string | null;
}) {
  const [courses, setCourses] = useState<StudentCourseRecord[]>(initialCourses);
  const [filter, setFilter] = useState<FilterTab>(initialFilter);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<StudentCourseRecord | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StudentCourseRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const editDialogRef = useRef<HTMLDialogElement>(null);

  // Form state for Add/Edit dialog
  const [formCode, setFormCode] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formCredits, setFormCredits] = useState("3");
  const [formGrade, setFormGrade] = useState("");
  const [formTerm, setFormTerm] = useState(defaultTerm);
  const [formStatus, setFormStatus] = useState<StudentCourseRecord["status"]>("completed");
  const [formSource, setFormSource] =
    useState<StudentCourseRecord["credit_source"]>("institutional");

  useEffect(() => {
    const dlg = editDialogRef.current;
    if (!dlg) return;
    if ((editing || adding) && !dlg.open) {
      dlg.showModal();
    } else if (!editing && !adding && dlg.open) {
      dlg.close();
    }
  }, [editing, adding]);

  const openEditModal = (c: StudentCourseRecord) => {
    setAdding(false);
    setEditing(c);
    setFormCode(c.course_code);
    setFormTitle(c.title);
    setFormCredits(String(c.credits));
    setFormGrade(c.grade ?? "");
    setFormTerm(c.term);
    setFormStatus(c.status);
    setFormSource(c.credit_source);
  };

  const openAddModal = () => {
    setEditing(null);
    setAdding(true);
    setFormCode("");
    setFormTitle("");
    setFormCredits("3");
    setFormGrade("A");
    setFormTerm(defaultTerm);
    setFormStatus("completed");
    setFormSource("manual");
  };

  const closeFormModal = () => {
    setEditing(null);
    setAdding(false);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      if (editing) {
        const res = await fetch(`/api/courses/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseCode: formCode,
            title: formTitle,
            credits: Number(formCredits),
            grade: formGrade.trim() ? formGrade.trim() : null,
            term: formTerm,
            status: formStatus,
            creditSource: formSource,
            verifiedByUser: true,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setFeedback(json.error ?? "Failed to update course.");
        } else {
          setCourses((prev) =>
            prev.map((row) => (row.id === editing.id ? json.course : row)),
          );
          setFeedback(`Updated ${json.course.course_code}.`);
          closeFormModal();
        }
      } else {
        const res = await fetch("/api/courses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseCode: formCode,
            title: formTitle,
            credits: Number(formCredits),
            grade: formGrade.trim() ? formGrade.trim() : null,
            term: formTerm,
            status: formStatus,
            creditSource: formSource,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setFeedback(json.error ?? "Failed to add course.");
        } else {
          setCourses((prev) => [...prev, json.course]);
          setFeedback(`Added ${json.course.course_code}.`);
          closeFormModal();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCourse = async (c: StudentCourseRecord) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/courses/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          verifiedByUser: true,
          status: c.status === "needs_review" ? "completed" : c.status,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setCourses((prev) => prev.map((r) => (r.id === c.id ? json.course : r)));
        setFeedback(`Verified ${c.course_code}.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/courses/${deleteTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        setCourses((prev) => prev.filter((r) => r.id !== deleteTarget.id));
        setFeedback(`Removed ${deleteTarget.course_code}.`);
      }
    } finally {
      setDeleteTarget(null);
      setBusy(false);
    }
  };

  const filtered = courses.filter((c) => {
    if (filter === "completed" && c.status !== "completed") return false;
    if (filter === "in_progress" && c.status !== "in_progress" && c.status !== "planned")
      return false;
    if (
      filter === "transfer" &&
      c.credit_source !== "ap_exam" &&
      c.credit_source !== "transfer"
    )
      return false;
    if (filter === "needs_review" && c.status !== "needs_review" && !c.is_ambiguous)
      return false;

    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        c.course_code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.term.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const counts = {
    all: courses.length,
    completed: courses.filter((c) => c.status === "completed").length,
    in_progress: courses.filter((c) => c.status === "in_progress" || c.status === "planned").length,
    transfer: courses.filter((c) => c.credit_source === "ap_exam" || c.credit_source === "transfer").length,
    needs_review: courses.filter((c) => c.status === "needs_review" || c.is_ambiguous).length,
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList role="group" aria-label="Course filters">
          {(
            [
              ["all", `All (${counts.all})`],
              ["completed", `Completed (${counts.completed})`],
              ["in_progress", `In Progress (${counts.in_progress})`],
              ["transfer", `AP & Transfer (${counts.transfer})`],
              ["needs_review", `Needs Review (${counts.needs_review})`],
            ] as Array<[FilterTab, string]>
          ).map(([key, label]) => (
            <TabsTrigger
              key={key}
              active={filter === key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="flex flex-wrap items-center gap-2.5">
          <search>
            <form
              onSubmit={(e) => e.preventDefault()}
              className="relative flex items-center"
            >
              <label htmlFor="course-search" className="visually-hidden">
                Filter courses by code, title, or term
              </label>
              <Search
                className="pointer-events-none absolute start-2.5 h-3.5 w-3.5 text-zinc-500"
                aria-hidden="true"
              />
              <Input
                id="course-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by code or title..."
                className="h-9 w-56 ps-8 text-sm"
              />
            </form>
          </search>

          <Button
            variant="default"
            size="sm"
            disabled={!supabaseConfigured}
            onClick={openAddModal}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Course</span>
          </Button>
        </div>
      </div>

      <div aria-live="polite">
        {feedback ? (
          <Alert variant="success">
            <Check className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>{feedback}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {courses.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <p className="text-sm text-zinc-600">
              No courses loaded yet. Upload your APAS PDF or add courses manually.
            </p>
            <Link href="/upload" className={buttonVariants({ variant: "default" })}>
              Upload APAS PDF
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="courses-table-caption"
          className="gp-table-wrapper gp-table-responsive"
        >
          <table className="gp-table">
            <caption id="courses-table-caption" className="visually-hidden">
              Parsed and manually verified student coursework
            </caption>
            <thead>
              <tr>
                <th scope="col">Course</th>
                <th scope="col">Title</th>
                <th scope="col">Term</th>
                <th scope="col">Credits</th>
                <th scope="col">Grade</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="font-code text-xs font-semibold text-zinc-950 whitespace-nowrap">
                    {c.course_code}
                  </th>
                  <td data-label="Title">
                    <div className="space-y-1">
                      <p className="font-medium text-zinc-950">{c.title}</p>
                      {(() => {
                        const normCode = normalizeCourseCode(c.course_code);
                        const capReason = unappliedMajorReasons[normCode];
                        const rawCatalogTags =
                          secondaryProgramCode
                            ? getCombinedRequirementTagsForPrograms(
                                c.course_code,
                                [
                                  { programCode, subplanId },
                                  { programCode: secondaryProgramCode, subplanId: secondarySubplanId },
                                ],
                              )
                            : programCode && programCode !== DEFAULT_PROGRAM_CODE
                              ? getApprovedRequirementTagsForProgram(
                                  c.course_code,
                                  programCode,
                                  undefined,
                                  subplanId,
                                )
                              : getApprovedRequirementTagsForCourse(c.course_code);
                        const catalogTags = rawCatalogTags
                          .filter(
                            (t) =>
                              !(
                                (c.credit_source === "ap_exam" || c.credit_source === "transfer") &&
                                (t.id === "writing-intensive" || t.id === "upper-div-major-wi")
                              ) &&
                              !(
                                capReason &&
                                (t.id === "tech-additional" || t.id === "core-ee-electives")
                              ),
                          )
                          .map((t) => t.label);
                        const merged = [...catalogTags];
                        const seenLower = new Set(merged.map((m) => m.toLowerCase()));
                        for (const req of c.applied_requirements ?? []) {
                          const trimmed = req.trim();
                          if (!trimmed) continue;
                          if (/do(?:es)?\s+not\s+count|non-applicable\s+credits/i.test(trimmed)) {
                            continue;
                          }
                          const lower = trimmed.toLowerCase();
                          if (
                            Array.from(seenLower).some(
                              (s) => s.includes(lower) || lower.includes(s),
                            )
                          ) {
                            continue;
                          }
                          seenLower.add(lower);
                          merged.push(trimmed);
                        }
                        if (merged.length === 0 && !capReason) return null;
                        return (
                          <div className="space-y-1 pt-0.5">
                            {merged.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {merged.map((reqLabel) => (
                                  <Badge
                                    key={reqLabel}
                                    variant="secondary"
                                    className="px-1.5 py-0.5 text-[11px] font-medium text-zinc-600"
                                  >
                                    {reqLabel}
                                  </Badge>
                                ))}
                              </div>
                            ) : null}
                            {capReason ? (
                              <Badge variant="partial" className="gap-1 py-0.5 text-[11px]">
                                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{capReason}</span>
                              </Badge>
                            ) : null}
                          </div>
                        );
                      })()}
                      {c.is_ambiguous && c.ambiguity_reason ? (
                        <p className="inline-flex items-center gap-1 text-xs font-medium text-[#7c3e08]">
                          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{c.ambiguity_reason}</span>
                        </p>
                      ) : null}
                    </div>
                  </td>
                  <td data-label="Term" className="whitespace-nowrap text-xs text-zinc-900">
                    {c.term}
                  </td>
                  <td data-label="Credits" className="font-code text-xs whitespace-nowrap text-zinc-900">
                    {Number(c.credits).toFixed(1)}
                  </td>
                  <td data-label="Grade" className="font-code text-xs whitespace-nowrap text-zinc-900">
                    {c.grade ?? "—"}
                  </td>
                  <td data-label="Status" className="whitespace-nowrap">
                    <StatusBadge
                      status={
                        c.status === "completed"
                          ? "complete"
                          : c.status === "in_progress" || c.status === "planned"
                            ? "in_progress"
                            : "needs_review"
                      }
                    />
                  </td>
                  <td data-label="Actions" className="whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      {c.is_ambiguous || c.status === "needs_review" ? (
                        <Button
                          variant="outline-success"
                          size="xs"
                          disabled={busy}
                          onClick={() => handleConfirmCourse(c)}
                          aria-label={`Verify ${c.course_code}`}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Verify</span>
                        </Button>
                      ) : null}
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={busy}
                        onClick={() => openEditModal(c)}
                        aria-label={`Edit ${c.course_code}`}
                        className="px-2"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="outline-destructive"
                        size="xs"
                        disabled={busy}
                        onClick={() => setDeleteTarget(c)}
                        aria-label={`Remove ${c.course_code}`}
                        className="px-2"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit / Add Modal */}
      <Dialog
        dialogRef={editDialogRef}
        aria-labelledby="course-modal-title"
        onCancel={(e) => {
          e.preventDefault();
          closeFormModal();
        }}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <form onSubmit={handleSaveForm}>
          <DialogHeader>
            <h1 id="course-modal-title" className="font-editorial text-xl font-semibold text-zinc-950">
              {editing ? `Edit ${editing.course_code}` : "Add Course Manually"}
            </h1>
          </DialogHeader>

          <div className="p-6 grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="mc-code" className="text-xs">
                Course Code
              </Label>
              <Input
                id="mc-code"
                required
                autoFocus
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                className="font-code"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="mc-term" className="text-xs">
                Term
              </Label>
              <Input
                id="mc-term"
                required
                value={formTerm}
                onChange={(e) => setFormTerm(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <Label htmlFor="mc-title" className="text-xs">
                Title
              </Label>
              <Input
                id="mc-title"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="mc-credits" className="text-xs">
                Credits
              </Label>
              <Input
                id="mc-credits"
                type="number"
                step="0.5"
                min={0}
                max={20}
                required
                value={formCredits}
                onChange={(e) => setFormCredits(e.target.value)}
                className="font-code"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="mc-grade" className="text-xs">
                Grade (leave blank if In Progress)
              </Label>
              <Input
                id="mc-grade"
                value={formGrade}
                onChange={(e) => setFormGrade(e.target.value)}
                className="font-code"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="mc-status" className="text-xs">
                Status
              </Label>
              <Select
                id="mc-status"
                value={formStatus}
                onChange={(e) =>
                  setFormStatus(e.target.value as StudentCourseRecord["status"])
                }
              >
                <option value="completed">Completed</option>
                <option value="in_progress">In Progress / Enrolled</option>
                <option value="planned">Planned</option>
                <option value="needs_review">Needs Review</option>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="mc-source" className="text-xs">
                Credit Source
              </Label>
              <Select
                id="mc-source"
                value={formSource}
                onChange={(e) =>
                  setFormSource(e.target.value as StudentCourseRecord["credit_source"])
                }
              >
                <option value="institutional">Institutional (UMN)</option>
                <option value="ap_exam">AP Exam</option>
                <option value="transfer">Transfer</option>
                <option value="manual">Manual Entry</option>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeFormModal}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save Course"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Remove ${deleteTarget?.course_code ?? "course"}?`}
        description="This removes the course from your GopherPlan profile and updates your degree audit calculations."
        confirmLabel="Remove Course"
        destructive
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
