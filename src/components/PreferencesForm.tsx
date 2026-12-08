"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save, RefreshCw, AlertCircle, CheckCircle2, AlertTriangle } from "lucide-react";
import { getUpcomingGraduationTerms } from "@/lib/planner/terms";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label, Separator } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { InfoTip } from "@/components/ui/info-tip";

const CAREER_TRACKS = [
  { id: "embedded-systems", label: "Embedded Systems & Microcontrollers" },
  { id: "controls-robotics", label: "Controls, Robotics & Autonomy" },
  { id: "power-energy", label: "Power Systems, Drives & Energy" },
  { id: "signal-processing-ml", label: "Signal Processing, ML & Communications" },
  { id: "vlsi-chip-design", label: "VLSI, Digital Design & Computer Architecture" },
  { id: "semiconductors-devices", label: "Semiconductors & Microelectronics" },
  { id: "rf-optics-photonics", label: "RF, Magnetics, Optics & Photonics" },
  { id: "biomedical", label: "Biomedical Instrumentation" },
];

export function PreferencesForm({
  initialCatalogYear,
  initialGradTerm,
  initialMaxCredits,
  initialStrategy,
  initialCareers,
  initialFavoriteSubjects,
  initialDislikedSubjects,
  initialDislikedCourses,
  supabaseConfigured,
  gradTermOptions,
}: {
  initialCatalogYear: string;
  initialGradTerm: string;
  initialMaxCredits: number;
  initialStrategy: "balanced" | "gpa" | "career";
  initialCareers: string[];
  initialFavoriteSubjects: string[];
  initialDislikedSubjects: string[];
  initialDislikedCourses: string[];
  supabaseConfigured: boolean;
  gradTermOptions?: string[];
}) {
  const router = useRouter();
  const [catalogYear, setCatalogYear] = useState(initialCatalogYear);
  const [expectedGradTerm, setExpectedGradTerm] = useState(initialGradTerm);
  const termOptions =
    gradTermOptions && gradTermOptions.length > 0
      ? gradTermOptions
      : getUpcomingGraduationTerms(new Date(), 10, initialGradTerm);
  const [maxCreditsInput, setMaxCreditsInput] = useState(String(initialMaxCredits));
  const [planStyle, setPlanStyle] = useState<"balanced" | "gpa" | "career">(initialStrategy);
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

  const handleSave = async (regenerateAfter: boolean) => {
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
          catalogYear,
          expectedGradTerm,
          maxCreditsPerSemester: resolvedMaxCredits,
          planStyle,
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
        setSaving(false);
        return;
      }

      if (regenerateAfter) {
        const planRes = await fetch("/api/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            strategy: planStyle,
            targetGradTerm: expectedGradTerm,
            maxCreditsPerSemester: resolvedMaxCredits,
            excludedCourses: excludedList,
            save: true,
          }),
        });
        if (!planRes.ok) {
          const pj = await planRes.json();
          setError(pj.error ?? "Preferences saved, but plan regeneration failed.");
          setSaving(false);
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

  return (
    <Card className="overflow-hidden">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSave(false);
        }}
      >
        <CardContent className="space-y-6 pt-6">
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
              Default Optimization Strategy
            </legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ["balanced", "Balanced", "Equal blend of career fit, GopherGrades history, and workload"],
                  ["gpa", "GPA-Focused", "Prioritizes higher historical A/A- distributions after requirements"],
                  ["career", "Career-Focused", "Prioritizes specialty tracks matching your career interests"],
                ] as const
              ).map(([val, title, desc]) => (
                <label
                  key={val}
                  className={`cursor-pointer rounded-md border p-3.5 text-sm space-y-1 transition-colors ${
                    planStyle === val
                      ? "border-[#7a0019]/60 bg-[#7a0019]/8"
                      : "border-zinc-200 bg-zinc-50/70 hover:bg-zinc-100"
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-zinc-950">
                    <input
                      type="radio"
                      name="planStyle"
                      value={val}
                      checked={planStyle === val}
                      onChange={() => setPlanStyle(val)}
                      className="h-4 w-4 accent-[#7a0019]"
                    />
                    <span>{title}</span>
                  </div>
                  <p className="text-xs text-zinc-600 ps-6">{desc}</p>
                </label>
              ))}
            </div>
          </fieldset>

          <Separator />

          <fieldset className="space-y-3">
            <legend className="font-editorial text-lg font-semibold text-zinc-950">
              Career Interests &amp; Subject Affinity
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {CAREER_TRACKS.map((track) => {
                const checked = careerInterests.includes(track.id);
                return (
                  <label
                    key={track.id}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-sm transition-colors ${
                      checked
                        ? "border-[#7a0019]/60 bg-[#7a0019]/8 font-medium text-zinc-950"
                        : "border-zinc-200 bg-zinc-50/70 text-zinc-900 hover:bg-zinc-100"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCareer(track.id)}
                      className="h-4 w-4 accent-[#7a0019]"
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
