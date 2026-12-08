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
      <SetupNoticeBanner supabaseConfigured={ctx.env.isSupabaseConfigured} />
      <header className="border-b border-zinc-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[84rem] items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#7a0019]/10 text-[#7a0019]">
              <BookOpenCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span className="font-editorial text-xl font-semibold text-zinc-950">Gradpath</span>
          </div>
          <nav aria-label="Landing actions" className="flex items-center gap-2.5">
            {ctx.user ? (
              <Link
                href="/plan"
                className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[#7a0019] px-4 py-2 text-sm font-medium text-white no-underline shadow-xs hover:bg-[#5c0013]"
              >
                <span>Open Graduation Plan</span>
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

      <main id="main-content" className="mx-auto w-full max-w-[64rem] flex-1 px-5 py-12 space-y-10">
        <div className="space-y-5 max-w-[46rem]">
          <h1 className="font-editorial text-4xl font-semibold tracking-tight text-zinc-950 sm:text-[2.75rem] leading-[1.15]">
            Know what remains to graduate—and when to take it.
          </h1>

          <p className="max-w-[58ch] text-base leading-relaxed text-zinc-600">
            Upload your UMN Electrical Engineering APAS PDF to track completed and locked degree
            requirements and build a semester-by-semester plan around prerequisites and offerings.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/auth?mode=signup"
              className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#7a0019] px-5 py-2.5 text-sm font-semibold text-white no-underline shadow-xs hover:bg-[#5c0013]"
            >
              <span>Start with Your APAS PDF</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/auth"
              className="inline-flex min-h-11 items-center rounded-md border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-900 no-underline shadow-xs hover:bg-zinc-50"
            >
              Sign In
            </Link>
          </div>
        </div>

        <ol className="grid gap-4 sm:grid-cols-3 list-none p-0 m-0 border-t border-zinc-200 pt-8">
          <li className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-1.5">
            <div className="flex items-center gap-2 text-[#7a0019] font-semibold text-sm">
              <FileCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>1. Parse APAS PDF</span>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Extracts completed courses, AP/transfer credits, and current enrollment from your PDF.
            </p>
          </li>
          <li className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-1.5">
            <div className="flex items-center gap-2 text-[#7a0019] font-semibold text-sm">
              <CheckSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>2. Audit Requirements</span>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Evaluates catalog-year core, labs, 4xxx/5xxx EE minimums, breadth/depth, and LibEds.
            </p>
          </li>
          <li className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-1.5">
            <div className="flex items-center gap-2 text-[#7a0019] font-semibold text-sm">
              <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>3. Plan Semesters</span>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Maps semesters respecting prerequisites, offering seasons, summer terms, and credit caps.
            </p>
          </li>
        </ol>
      </main>

      <PortalFooter />
    </div>
  );
}
