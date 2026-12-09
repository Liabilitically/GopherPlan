"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, SkipForward, AlertCircle, AlertTriangle } from "lucide-react";
import { getUpcomingGraduationTerms } from "@/lib/planner/terms";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label, Separator } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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

export function OnboardingForm({
  initialProgramCode = DEFAULT_PROGRAM_CODE,
  initialSubplanId = null,
  initialSecondaryProgramCode = null,
  initialSecondarySubplanId = null,
  initialCatalogYear = "Fall 2025",
  initialGradTerm = "Spring 2029",
  initialMaxCredits = 16,
  initialCareers = [],
  initialFavoriteSubjects = [],
  initialDislikedSubjects = [],
  gradTermOptions,
}: {
  initialProgramCode?: string;
  initialSubplanId?: string | null;
  initialSecondaryProgramCode?: string | null;
  initialSecondarySubplanId?: string | null;
  initialCatalogYear?: string;
  initialGradTerm?: string;
  initialMaxCredits?: number;
  initialCareers?: string[];
  initialFavoriteSubjects?: string[];
  initialDislikedSubjects?: string[];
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
  const [favoriteSubjectsText, setFavoriteSubjectsText] = useState(
    initialFavoriteSubjects.join(", "),
  );
  const [dislikedSubjectsText, setDislikedSubjectsText] = useState(
    initialDislikedSubjects.join(", "),
  );
  const [submitting, setSubmitting] = useState(false);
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

  const saveProfile = async (skipOptional: boolean) => {
    const resolvedMaxCredits = commitMaxCredits();
    setSubmitting(true);
    setError(null);
    try {
      const parseTags = (raw: string) =>
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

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
          careerInterests: skipOptional ? [] : careerInterests,
          favoriteSubjects: skipOptional ? [] : parseTags(favoriteSubjectsText),
          dislikedSubjects: skipOptional ? [] : parseTags(dislikedSubjectsText),
          onboardingCompleted: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not save onboarding profile.");
        setSubmitting(false);
        return;
      }
      router.push("/upload");
      router.refresh();
    } catch {
      setError("Network error saving your academic profile.");
      setSubmitting(false);
    }
  };

  return (
    <Card className="overflow-hidden">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveProfile(false);
        }}
      >
        <CardHeader className="border-b border-zinc-200 bg-zinc-50/60 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="brand">Step 1 of 2 — Academic Program Setup</Badge>
          </div>
          <CardTitle className="font-editorial text-2xl font-semibold text-zinc-950">
            Confirm your degree program &amp; planning targets
          </CardTitle>
          <CardDescription>
            Next, you will upload your APAS PDF so GopherPlan can load your coursework automatically.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6 pt-6">
          <fieldset className="space-y-4">
            <legend className="font-editorial text-lg font-semibold text-zinc-950 mb-2">
              Institution &amp; Degree Program
            </legend>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ob-university">University &amp; Campus</Label>
                <Select id="ob-university" name="university" defaultValue="umn-tc">
                  <option value="umn-tc">University of Minnesota — Twin Cities</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ob-college">College</Label>
                <Select id="ob-college" name="college" defaultValue="cse">
                  <option value="cse">College of Science and Engineering (CSE)</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ob-major">
                  {isDoubleMajor ? "Primary Major / Degree" : "Major / Degree"}
                </Label>
                <Select
                  id="ob-major"
                  name="major"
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
                  <Label htmlFor="ob-subplan">
                    {isDoubleMajor ? "Primary Sub-Plan / Specialization" : "Sub-Plan / Specialization"}
                  </Label>
                  <Select
                    id="ob-subplan"
                    name="subplan"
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
                      You will upload two separate APAS PDFs (one per major), track two separate requirement tables, and get one combined graduation plan.
                    </span>
                  </span>
                </label>

                {isDoubleMajor ? (
                  <div className="grid gap-4 sm:grid-cols-2 pt-1 border-t border-zinc-200/80">
                    <div className="space-y-1.5">
                      <Label htmlFor="ob-second-major">Second Major / Degree</Label>
                      <Select
                        id="ob-second-major"
                        name="secondaryMajor"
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
                        <Label htmlFor="ob-second-subplan">Second Major Sub-Plan / Specialization</Label>
                        <Select
                          id="ob-second-subplan"
                          name="secondarySubplan"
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

              <div className="space-y-1.5">
                <Label htmlFor="ob-catalog-year">Catalog Year</Label>
                <Select
                  id="ob-catalog-year"
                  name="catalogYear"
                  value={catalogYear}
                  onChange={(e) => setCatalogYear(e.target.value)}
                >
                  <option value="Fall 2024">Fall 2024</option>
                  <option value="Fall 2025">Fall 2025</option>
                  <option value="Fall 2026">Fall 2026 (2026–2027)</option>
                </Select>
              </div>
            </div>
          </fieldset>

          <Separator />

          <fieldset className="space-y-4">
            <legend className="font-editorial text-lg font-semibold text-zinc-950 mb-2">
              Graduation Timeline &amp; Workload
            </legend>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ob-grad-term">Expected Graduation Semester</Label>
                <Select
                  id="ob-grad-term"
                  name="expectedGradTerm"
                  value={expectedGradTerm}
                  onChange={(e) => setExpectedGradTerm(e.target.value)}
                >
                  {termOptions.map((term) => (
                    <option key={term} value={term}>
                      {term}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-1">
                  <Label htmlFor="ob-max-credits">Maximum Credits per Semester</Label>
                  <InfoTip label="Semester credit load details" title="Semester Credit Limits">
                    <p>Supports 6–24 credits per semester. Taking over 20 credits requires consulting your academic advisor/counselor.</p>
                  </InfoTip>
                </div>
                <Input
                  id="ob-max-credits"
                  name="maxCreditsPerSemester"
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
                    <span>Taking over 20 credits requires consulting with your counselor.</span>
                  </p>
                ) : null}
              </div>
            </div>
          </fieldset>

          <Separator />

          <fieldset className="space-y-4">
            <div>
              <legend className="font-editorial text-lg font-semibold text-zinc-950">
                Optional Career Interests &amp; Course Preferences
              </legend>
              <p className="text-xs text-zinc-500 mt-0.5">
                Skip or adjust anytime in Account Settings.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {careerTrackOptions.map((track) => {
                const checked = careerInterests.includes(track.id);
                return (
                  <label
                    key={track.id}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2.5 text-sm transition-colors ${
                      checked
                        ? "border-[#6d001f]/60 bg-[#6d001f]/8 font-medium text-zinc-950"
                        : "border-zinc-200 bg-zinc-50/60 text-zinc-800 hover:bg-zinc-100/70"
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

            <div className="grid gap-4 sm:grid-cols-2 pt-1">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1">
                  <Label htmlFor="ob-fav-subj">Preferred topics / departments (optional)</Label>
                  <InfoTip label="Format example" title="Preferred Topics">
                    <p>Comma-separated keywords, e.g. DSP, FPGA, CSCI.</p>
                  </InfoTip>
                </div>
                <Input
                  id="ob-fav-subj"
                  type="text"
                  placeholder="DSP, FPGA, CSCI"
                  value={favoriteSubjectsText}
                  onChange={(e) => setFavoriteSubjectsText(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-1">
                  <Label htmlFor="ob-disliked-subj">Topics / areas to avoid (optional)</Label>
                  <InfoTip label="Format example" title="Areas to Avoid">
                    <p>Comma-separated subjects, e.g. Photonics, Chemistry.</p>
                  </InfoTip>
                </div>
                <Input
                  id="ob-disliked-subj"
                  type="text"
                  placeholder="Photonics, Chemistry"
                  value={dislikedSubjectsText}
                  onChange={(e) => setDislikedSubjectsText(e.target.value)}
                />
              </div>
            </div>
          </fieldset>

          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>

        <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50/50 py-4">
          <Button
            variant="outline"
            disabled={submitting}
            onClick={() => saveProfile(true)}
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            <span>Skip optional preferences</span>
          </Button>

          <Button type="submit" disabled={submitting}>
            <span>{submitting ? "Saving..." : "Continue to APAS Upload"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
