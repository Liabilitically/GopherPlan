import Link from "next/link";
import { Suspense } from "react";
import { BookOpenCheck, FileCheck2, Compass, CheckSquare, ArrowRight } from "lucide-react";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { getStudentPortalContext } from "@/lib/student/session";

async function HeaderActions() {
  const ctx = await getStudentPortalContext();
  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <header className="border-b border-zinc-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[84rem] items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#7a0019]/10 text-[#7a0019]">
              <BookOpenCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span className="font-editorial text-xl font-semibold text-zinc-950">
              Gradpath
            </span>
            <span className="hidden sm:inline-block border-s border-zinc-200 ps-3 text-xs text-zinc-500">
              Academic Degree &amp; Graduation Planner
            </span>
          </div>
          <nav aria-label="Landing actions" className="flex items-center gap-2.5">
            {ctx.user ? (
              <Link
                href="/dashboard"
                className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[#7a0019] px-4 py-2 text-sm font-medium text-white no-underline shadow-xs hover:bg-[#5c0013]"
              >
                <span>Open Academic Portal</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/auth"
                  className="inline-flex min-h-10 items-center rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 no-underline shadow-xs hover:bg-zinc-50"
                >
                  Sign In
                </Link>
                <Link
                  href="/auth?mode=signup"
                  className="inline-flex min-h-10 items-center rounded-md bg-[#7a0019] px-4 py-2 text-sm font-medium text-white no-underline shadow-xs hover:bg-[#5c0013]"
                >
                  Create Account
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
    </>
  );
}

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="h-14 border-b border-zinc-200 bg-white" />}>
        <HeaderActions />
      </Suspense>

      <main id="main-content" className="mx-auto w-full max-w-[84rem] flex-1 px-5 py-12">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-100/80 px-3.5 py-1 text-xs font-medium text-zinc-700">
              <span>Initial Catalog Scope: University of Minnesota Twin Cities — Electrical Engineering B.E.E.</span>
            </div>

            <h1 className="font-editorial text-4xl font-semibold tracking-tight text-zinc-950 sm:text-[2.75rem] leading-[1.15]">
              Know exactly what remains to graduate—and when to take it.
            </h1>

            <p className="max-w-[62ch] text-base leading-relaxed text-zinc-600">
              Gradpath eliminates manual spreadsheet tracking across APAS degree audits,
              catalog rules, prerequisite chains, and grade history. Upload your APAS PDF
              to audit completed and in-progress coursework against your exact catalog year,
              then generate a feasible semester-by-semester graduation plan.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/auth?mode=signup"
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#7a0019] px-5 py-2.5 text-sm font-semibold text-white no-underline shadow-xs hover:bg-[#5c0013]"
              >
                <span>Start with Your APAS Report</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/auth"
                className="inline-flex min-h-11 items-center rounded-md border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-900 no-underline shadow-xs hover:bg-zinc-50"
              >
                Sign In with Google or Email
              </Link>
            </div>

            <section aria-labelledby="how-it-works" className="border-t border-zinc-200 pt-7">
              <h2 id="how-it-works" className="font-editorial text-xl font-semibold text-zinc-950 mb-4">
                How Gradpath works alongside your university systems
              </h2>
              <ol className="grid gap-4 sm:grid-cols-3 list-none p-0 m-0">
                <li className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-2">
                  <div className="flex items-center gap-2 text-[#7a0019] font-semibold text-sm">
                    <FileCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>1. Structured APAS Extraction</span>
                  </div>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Reads every page of your uAchieve PDF to distinguish completed, AP/transfer,
                    and in-progress coursework without miscounting listed elective options.
                  </p>
                </li>
                <li className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-2">
                  <div className="flex items-center gap-2 text-[#7a0019] font-semibold text-sm">
                    <CheckSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>2. Deterministic Audit Rules</span>
                  </div>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Evaluates official catalog-year degree rules: required core, labs, 4xxx/5xxx
                    EE minimums, specialty breadth &amp; depth, and writing-intensive limits.
                  </p>
                </li>
                <li className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-2">
                  <div className="flex items-center gap-2 text-[#7a0019] font-semibold text-sm">
                    <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>3. Feasible Semester Plan</span>
                  </div>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Schedules valid semesters respecting prerequisite chains, offering terms,
                    credit caps, career focus, and GopherGrades distributions.
                  </p>
                </li>
              </ol>
            </section>
          </div>

          <aside
            aria-label="Scope and academic integrity commitments"
            className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white p-6 shadow-xs space-y-5"
          >
            <div className="border-b border-zinc-100 pb-3">
              <p className="font-code text-xs uppercase tracking-wider text-[#7a0019] font-semibold">
                Academic Planning Scope
              </p>
              <h2 className="font-editorial text-xl font-semibold text-zinc-950 mt-1">
                Built for long-range degree planning, not registration
              </h2>
            </div>

            <dl className="space-y-3 text-sm">
              <div className="border-b border-zinc-100 pb-3">
                <dt className="font-semibold text-zinc-950">Catalog Authority</dt>
                <dd className="text-zinc-600 mt-0.5">
                  Modeled directly from UMN Twin Cities Coursedog program{" "}
                  <span className="font-code text-xs bg-zinc-100 px-1.5 py-0.5 rounded">026421707</span>{" "}
                  with catalog-year rule versioning (Fall 2024–2026).
                </dd>
              </div>
              <div className="border-b border-zinc-100 pb-3">
                <dt className="font-semibold text-zinc-950">Complements Schedule Builder</dt>
                <dd className="text-zinc-600 mt-0.5">
                  Recommends which courses to take each semester (e.g., <span className="font-code text-xs">EE 4231</span> in Fall)
                  without replicating section meeting times, seats, or MyU logins.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-zinc-950">Privacy &amp; Deterministic Parsing</dt>
                <dd className="text-zinc-600 mt-0.5">
                  No university credentials are ever collected. Audit reports are parsed
                  deterministically on the server with student identifiers redacted, and raw PDFs are
                  never retained.
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      </main>

      <PortalFooter />
    </div>
  );
}
