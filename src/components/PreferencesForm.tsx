"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save, RefreshCw, AlertCircle, CheckCircle2, AlertTriangle, Upload } from "lucide-react";
import { getUpcomingGraduationTerms } from "@/lib/planner/terms";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label, Separator } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { InfoTip } from "@/components/ui/info-tip";
import {
  CSE_MAJORS,
  DEFAULT_PROGRAM_CODE,
  getCseMajorSummary,
} from "@/data/cse-majors";

const EE_CAREER_TRACKS = [
  { id: "embedded-systems", label: "Embedded Systems & Microcontrollers" },
  { id: "controls-robotics", label: "Controls, Robotics & Autonomy" },
  { id: "power-energy", label: "Power Systems, Drives & Energy" },
  { id: "signal-processing-ml", label: "Signal Processing, ML & Communications" },
  { id: "vlsi-chip-design", label: "VLSI, Digital Design & Computer Architecture" },
  { id: "semiconductors-devices", label: "Semiconductors & Microelectronics" },
  { id: "rf-optics-photonics", label: "RF, Magnetics, Optics & Photonics" },
  { id: "biomedical", label: "Biomedical Instrumentation" },
];

const GENERAL_CSE_TRACKS = [
  { id: "software-ai", label: "Software Engineering, AI & Data Science" },
  { id: "systems-hardware", label: "Systems, Hardware & Embedded Design" },
  { id: "controls-robotics", label: "Robotics, Controls & Autonomy" },
  { id: "energy-sustainability", label: "Energy, Environment & Infrastructure" },
  { id: "biomedical-health", label: "Bioengineering & Health Technology" },
  { id: "research-grad", label: "Research, Modeling & Graduate School" },
];

export function PreferencesForm({
  initialProgramCode = DEFAULT_PROGRAM_CODE,
  initialSubplanId = null,
  initialSecondaryProgramCode = null,
  initialSecondarySubplanId = null,
  hasSecondaryReport = false,
  initialCatalogYear,
  initialGradTerm,
  initialMaxCredits,
  initialCareers,
  initialFavoriteSubjects,
  initialDislikedSubjects,
  initialDislikedCourses,
  supabaseConfigured,
  gradTermOptions,
}: {
  initialProgramCode?: string;
  initialSubplanId?: string | null;
  initialSecondaryProgramCode?: string | null;
  initialSecondarySubplanId?: string | null;
  hasSecondaryReport?: boolean;
  initialCatalogYear: string;
  initialGradTerm: string;
  initialMaxCredits: number;
  initialStrategy?: "balanced" | "gpa" | "career";
  initialCareers: string[];
  initialFavoriteSubjects: string[];
  initialDislikedSubjects: string[];
  initialDislikedCourses: string[];
  supabaseConfigured: boolean;
  gradTermOptions?: string[];
}) {
  const router = useRouter();
  const [programCode, setProgramCode] = useState(initialProgramCode);
  const [subplanId, setSubplanId] = useState<string | null>(initialSubplanId);
  const [isDoubleMajor, setIsDoubleMajor] = useState(
    Boolean(initialSecondaryProgramCode && initialSecondaryProgramCode !== initialProgramCode),
  );
  const defaultAltMajor =
    CSE_MAJORS.find((m) => m.programCode !== initialProgramCode) ?? CSE_MAJORS[0];
  const [secondaryProgramCode, setSecondaryProgramCode] = useState(
    initialSecondaryProgramCode && initialSecondaryProgramCode !== initialProgramCode
      ? initialSecondaryProgramCode
      : defaultAltMajor.programCode,
  );
  const [secondarySubplanId, setSecondarySubplanId] = useState<string | null>(
    initialSecondaryProgramCode && initialSecondaryProgramCode !== initialProgramCode
      ? initialSecondarySubplanId ??
          getCseMajorSummary(initialSecondaryProgramCode).defaultSubplanId
      : defaultAltMajor.defaultSubplanId,
  );
  const selectedMajor = getCseMajorSummary(programCode);
  const selectedSecondaryMajor = getCseMajorSummary(secondaryProgramCode);
  const careerTrackOptions =
    programCode === DEFAULT_PROGRAM_CODE ||
    (isDoubleMajor && secondaryProgramCode === DEFAULT_PROGRAM_CODE)
      ? EE_CAREER_TRACKS
      : GENERAL_CSE_TRACKS;
  const [catalogYear, setCatalogYear] = useState(initialCatalogYear);
  const [expectedGradTerm, setExpectedGradTerm] = useState(initialGradTerm);
  const termOptions =
    gradTermOptions && gradTermOptions.length > 0
      ? gradTermOptions
      : getUpcomingGraduationTerms(new Date(), 10, initialGradTerm);
  const [maxCreditsInput, setMaxCreditsInput] = useState(String(initialMaxCredits));
  const [careerInterests, setCareerInterests] = useState<string[]>(initialCareers);
  const [favText, setFavText] = useState(initialFavoriteSubjects.join(", "));
  const [dislikedSubjText, setDislikedSubjText] = useState(initialDislikedSubjects.join(", "));
  const [dislikedCoursesText, setDislikedCoursesText] = useState(
    initialDislikedCourses.join(", "),
  );
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsedCreditsNum = Number(maxCreditsInput);
  const showCounselorNote =
    maxCreditsInput.trim() !== "" && Number.isFinite(parsedCreditsNum) && parsedCreditsNum > 20;

  const commitMaxCredits = (): number => {
    const raw = Number(maxCreditsInput);
    const normalized =
      !maxCreditsInput.trim() || !Number.isFinite(raw)
        ? 16
        : Math.min(24, Math.max(6, Math.round(raw)));
    setMaxCreditsInput(String(normalized));
    return normalized;
  };

  const toggleCareer = (id: string) => {
    setCareerInterests((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const saveProfileOnly = async (): Promise<boolean> => {
    const resolvedMaxCredits = commitMaxCredits();
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const parseTags = (s: string) =>
        s
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);

      const excludedList = parseTags(dislikedCoursesText).map((c) => c.toUpperCase());

      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programCode,
          subplanId,
          secondaryProgramCode: isDoubleMajor ? secondaryProgramCode : null,
          secondarySubplanId: isDoubleMajor ? secondarySubplanId : null,
          catalogYear,
          expectedGradTerm,
          maxCreditsPerSemester: resolvedMaxCredits,
          planStyle: "balanced",
          careerInterests,
          favoriteSubjects: parseTags(favText),
          dislikedSubjects: parseTags(dislikedSubjText),
          dislikedCourses: excludedList,
          onboardingCompleted: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to update preferences.");
        return false;
      }
      return true;
    } catch {
      setError("Network error while saving your preferences.");
      return false;
    }
  };

  const handleSave = async (regenerateAfter: boolean) => {
    try {
      const savedOk = await saveProfileOnly();
      if (!savedOk) return;

      if (regenerateAfter) {
        const parseTags = (s: string) =>
          s
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean);
        const excludedList = parseTags(dislikedCoursesText).map((c) => c.toUpperCase());
        const resolvedMaxCredits = commitMaxCredits();

        const planRes = await fetch("/api/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            programCode,
            subplanId,
            secondaryProgramCode: isDoubleMajor ? secondaryProgramCode : null,
            secondarySubplanId: isDoubleMajor ? secondarySubplanId : null,
            strategy: "balanced",
            targetGradTerm: expectedGradTerm,
            maxCreditsPerSemester: resolvedMaxCredits,
            excludedCourses: excludedList,
            save: true,
          }),
        });
        if (!planRes.ok) {
          const pj = await planRes.json();
          setError(pj.error ?? "Preferences saved, but plan regeneration failed.");
          return;
        }
        router.push("/plan");
        router.refresh();
        return;
      }

      setStatus("Preferences saved to your profile.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleUploadSecondApas = async () => {
    try {
      const savedOk = await saveProfileOnly();
      if (!savedOk) return;
      router.push("/upload?slot=secondary");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="overflow-hidden">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSave(false);
        }}
      >
        <CardContent className="space-y-6 pt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pref-major">
                {isDoubleMajor ? "Primary Major / Degree Program (CSE)" : "Major / Degree Program (CSE)"}
              </Label>
              <Select
                id="pref-major"
                value={programCode}
                onChange={(e) => {
                  const nextCode = e.target.value;
                  setProgramCode(nextCode);
                  const nextMajor = getCseMajorSummary(nextCode);
                  setSubplanId(nextMajor.defaultSubplanId);
                  if (nextCode === secondaryProgramCode) {
                    const nextAlt =
                      CSE_MAJORS.find((m) => m.programCode !== nextCode) ?? CSE_MAJORS[0];
                    setSecondaryProgramCode(nextAlt.programCode);
                    setSecondarySubplanId(nextAlt.defaultSubplanId);
                  }
                }}
              >
                {CSE_MAJORS.map((m) => (
                  <option key={m.programCode} value={m.programCode}>
                    {m.displayName} ({m.programCode})
                  </option>
                ))}
              </Select>
            </div>

            {selectedMajor.subplans.length > 0 ? (
              <div className="space-y-1.5">
                <Label htmlFor="pref-subplan">
                  {isDoubleMajor ? "Primary Sub-Plan / Track" : "Sub-Plan / Track"}
                </Label>
                <Select
                  id="pref-subplan"
                  value={subplanId ?? selectedMajor.defaultSubplanId ?? ""}
                  onChange={(e) => setSubplanId(e.target.value || null)}
                >
                  {selectedMajor.subplans.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.label}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}

            <div className="sm:col-span-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={isDoubleMajor}
                    onChange={(e) => setIsDoubleMajor(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#6d001f]"
                  />
                  <span>
                    <strong className="font-semibold text-zinc-950">
                      Plan for a Double Major (CSE)
                    </strong>
                    <span className="block text-xs text-zinc-500 mt-0.5">
                      Combines both majors in your graduation plan while showing two separate degree requirement tables and separate APAS upload slots.
                    </span>
                  </span>
                </label>

                {isDoubleMajor &&
                (!hasSecondaryReport ||
                  secondaryProgramCode !== initialSecondaryProgramCode) ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving || !supabaseConfigured}
                    onClick={handleUploadSecondApas}
                    className="border-[#6d001f]/25 bg-[#6d001f]/8 text-[#6d001f] hover:bg-[#6d001f]/15 shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{saving ? "Saving..." : "Upload Second APAS PDF"}</span>
                  </Button>
                ) : null}
              </div>

              {isDoubleMajor ? (
                <div className="grid gap-4 sm:grid-cols-2 pt-1 border-t border-zinc-200/80">
                  <div className="space-y-1.5">
                    <Label htmlFor="pref-second-major">Second Major / Degree Program (CSE)</Label>
                    <Select
                      id="pref-second-major"
                      value={secondaryProgramCode}
                      onChange={(e) => {
                        const nextCode = e.target.value;
                        setSecondaryProgramCode(nextCode);
                        const nextMajor = getCseMajorSummary(nextCode);
                        setSecondarySubplanId(nextMajor.defaultSubplanId);
                      }}
                    >
                      {CSE_MAJORS.filter((m) => m.programCode !== programCode).map((m) => (
                        <option key={m.programCode} value={m.programCode}>
                          {m.displayName} ({m.programCode})
                        </option>
                      ))}
                    </Select>
                  </div>

                  {selectedSecondaryMajor.subplans.length > 0 ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="pref-second-subplan">Second Major Sub-Plan / Track</Label>
                      <Select
                        id="pref-second-subplan"
                        value={secondarySubplanId ?? selectedSecondaryMajor.defaultSubplanId ?? ""}
                        onChange={(e) => setSecondarySubplanId(e.target.value || null)}
                      >
                        {selectedSecondaryMajor.subplans.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="pref-cat">Catalog Year</Label>
              <Select
                id="pref-cat"
                value={catalogYear}
                onChange={(e) => setCatalogYear(e.target.value)}
              >
                <option value="Fall 2024">Fall 2024</option>
                <option value="Fall 2025">Fall 2025</option>
                <option value="Fall 2026">Fall 2026 (2026–2027)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pref-grad">Target Graduation Semester</Label>
              <Select
                id="pref-grad"
                value={expectedGradTerm}
                onChange={(e) => setExpectedGradTerm(e.target.value)}
              >
                {termOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-1">
                <Label htmlFor="pref-maxcr">Max Credits per Semester</Label>
                <InfoTip label="Credit overload guidance" title="Credit Limit Policy">
                  <p>Supports 6–24 credits per semester. Taking over 20 credits requires consulting with your counselor.</p>
                </InfoTip>
              </div>
              <Input
                id="pref-maxcr"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={maxCreditsInput}
                onChange={(e) => {
                  if (/^\d*$/.test(e.target.value)) setMaxCreditsInput(e.target.value);
                }}
                onBlur={commitMaxCredits}
                className="font-code"
              />
              {showCounselorNote ? (
                <p className="flex items-start gap-1.5 text-xs text-[#7c3e08] pt-0.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Consult your counselor before taking over 20 credits.</span>
                </p>
              ) : null}
            </div>
          </div>

          <Separator />

          <fieldset className="space-y-3">
            <legend className="font-editorial text-lg font-semibold text-zinc-950">
              Career Interests &amp; Subject Affinity
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {careerTrackOptions.map((track) => {
                const checked = careerInterests.includes(track.id);
                return (
                  <label
                    key={track.id}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-sm transition-colors ${
                      checked
                        ? "border-[#6d001f]/60 bg-[#6d001f]/8 font-medium text-zinc-950"
                        : "border-zinc-200 bg-zinc-50/70 text-zinc-900 hover:bg-zinc-100"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCareer(track.id)}
                      className="h-4 w-4 accent-[#6d001f]"
                    />
                    <span>{track.label}</span>
                  </label>
                );
              })}
            </div>

            <div className="grid gap-4 sm:grid-cols-3 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="pref-fav" className="text-xs">
                  Favorite Subjects / Keywords
                </Label>
                <Input
                  id="pref-fav"
                  value={favText}
                  onChange={(e) => setFavText(e.target.value)}
                  placeholder="FPGA, DSP, Robotics"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pref-dis-subj" className="text-xs">
                  Disliked Subject Areas
                </Label>
                <Input
                  id="pref-dis-subj"
                  value={dislikedSubjText}
                  onChange={(e) => setDislikedSubjText(e.target.value)}
                  placeholder="Optics, Chemistry"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pref-dis-courses" className="text-xs">
                  Excluded Specific Courses
                </Label>
                <Input
                  id="pref-dis-courses"
                  value={dislikedCoursesText}
                  onChange={(e) => setDislikedCoursesText(e.target.value)}
                  className="font-code"
                  placeholder="EE 4501, EE 5163"
                />
              </div>
            </div>
          </fieldset>

          <div aria-live="polite">
            {error ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            {status && !error ? (
              <Alert variant="success">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{status}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        </CardContent>

        <CardFooter className="flex flex-wrap justify-end gap-3 border-t border-zinc-200 bg-zinc-50/50 py-4">
          <Button
            type="submit"
            variant="outline"
            disabled={saving || !supabaseConfigured}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>Save Preferences</span>
          </Button>

          <Button
            variant="default"
            disabled={saving || !supabaseConfigured}
            onClick={() => handleSave(true)}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? "Regenerating..." : "Save & Regenerate Plan"}</span>
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
