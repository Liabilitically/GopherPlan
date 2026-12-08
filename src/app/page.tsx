import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  ShieldCheck,
} from "lucide-react";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { buttonVariants } from "@/components/ui/button";
import { getStudentPortalContext } from "@/lib/student/session";

async function HeroSection() {
  const ctx = await getStudentPortalContext();

  return (
    <>
      <SetupNoticeBanner supabaseConfigured={ctx.env.isSupabaseConfigured} />
      <main
        id="main-content"
        className="relative flex flex-1 items-center overflow-hidden px-6 py-12 sm:py-16"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[28rem] bg-[radial-gradient(ellipse_at_top_left,_rgba(109,0,31,0.055),_transparent_55%),radial-gradient(ellipse_at_top_right,_rgba(244,226,133,0.16),_transparent_50%)]"
        />

        <div className="relative mx-auto grid w-full max-w-[72rem] items-center gap-12 lg:grid-cols-12 lg:gap-12">
          {/* Left Hero Stage */}
          <div className="relative z-10 space-y-6 lg:col-span-7">
            <div className="flex items-center gap-3.5 sm:gap-4">
              <Image
                src="/logo.png"
                alt=""
                width={512}
                height={512}
                priority
                aria-hidden="true"
                className="size-12 sm:size-14 rounded-full shrink-0 object-contain shadow-xs"
              />
              <h1 className="text-5xl sm:text-6xl font-extrabold tracking-tight text-[#6d001f] leading-none">
                GopherPlan
              </h1>
            </div>

            <p className="font-normal text-base sm:text-lg text-zinc-700 leading-relaxed">
              Know what remains to graduate &mdash; and when to take it.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {ctx.user ? (
                <Link
                  href="/plan"
                  className={`${buttonVariants({ variant: "default", size: "lg" })} no-underline`}
                >
                  <span>Open Graduation Plan</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link
                    href="/auth?mode=signup"
                    className={`${buttonVariants({ variant: "default", size: "lg" })} no-underline`}
                  >
                    <span>Get Started</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/auth"
                    className={`${buttonVariants({ variant: "outline", size: "lg" })} no-underline`}
                  >
                    Sign In
                  </Link>
                </>
              )}
            </div>

            <dl className="grid gap-3 border-t border-zinc-200/80 pt-5 sm:grid-cols-3 text-xs text-zinc-600 m-0">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6d001f]" aria-hidden="true" />
                <div>
                  <dt className="font-semibold text-zinc-900">Private APAS Parsing</dt>
                  <dd className="m-0 mt-0.5 text-zinc-500">IDs redacted; raw PDFs not saved</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <BookOpenCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6d001f]" aria-hidden="true" />
                <div>
                  <dt className="font-semibold text-zinc-900">2024–2026 Rules</dt>
                  <dd className="m-0 mt-0.5 text-zinc-500">Prereqs, labs &amp; breadth verified</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <BarChart3 className="mt-0.5 h-4 w-4 shrink-0 text-[#6d001f]" aria-hidden="true" />
                <div>
                  <dt className="font-semibold text-zinc-900">GopherGrades Data</dt>
                  <dd className="m-0 mt-0.5 text-zinc-500">Real A-rates &amp; term offerings</dd>
                </div>
              </div>
            </dl>
          </div>

          {/* Right Product Snapshot + Large Faint Goldy Backdrop */}
          <div className="relative pt-28 sm:pt-36 lg:col-span-5">
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute -top-4 sm:-top-8 -end-2 sm:-end-8 z-0 w-[21rem] sm:w-[29rem] opacity-[0.15]"
            >
              <Image
                src="/goldy.png"
                alt=""
                width={1040}
                height={826}
                priority
                className="h-auto w-full object-contain"
              />
            </div>

            <div className="relative z-10 overflow-hidden rounded-2xl border border-zinc-200/90 bg-white/92 shadow-md backdrop-blur-xs">
              <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-100/90 px-5 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#6d001f]" aria-hidden="true" />
                  <span className="text-sm font-semibold text-zinc-950">Fall 2027</span>
                </div>
                <span className="rounded-md border border-zinc-200 bg-white px-2.5 py-0.5 text-xs font-medium text-zinc-700">
                  Sample Semester
                </span>
              </div>

              <div className="divide-y divide-zinc-100">
                <div className="px-5 py-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-950 tabular-nums">
                        EE 4231
                      </span>
                      <span className="text-sm text-zinc-700">Linear Control Systems</span>
                    </div>
                    <span className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-600 tabular-nums">
                      3 cr
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <span className="rounded bg-[#8cb369]/18 px-1.5 py-0.5 text-[#354e1d] font-medium">
                      Offered Every Fall
                    </span>
                    <span>&middot;</span>
                    <span className="tabular-nums">57% A/A- (GopherGrades)</span>
                  </div>
                </div>

                <div className="px-5 py-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-950 tabular-nums">
                        EE 3601
                      </span>
                      <span className="text-sm text-zinc-700">
                        Transmission Lines, Fields &amp; Waves
                      </span>
                    </div>
                    <span className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-600 tabular-nums">
                      3 cr
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <span className="rounded bg-[#5b8e7d]/15 px-1.5 py-0.5 text-[#24473c] font-medium">
                      Prereqs Met
                    </span>
                    <span>&middot;</span>
                    <span>Required Core</span>
                  </div>
                </div>

                <div className="bg-zinc-50/70 px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium text-zinc-600">Major Credits Planned</span>
                  <div className="flex items-center gap-2.5">
                    <div className="h-2 w-24 overflow-hidden rounded-full bg-zinc-200">
                      <div className="h-full w-[88%] rounded-full bg-[#6d001f]" />
                    </div>
                    <span className="font-semibold text-zinc-900 tabular-nums">92 / 104</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[#fafafa]">
      <Suspense
        fallback={
          <main
            id="main-content"
            className="flex flex-1 items-center justify-center px-6 py-16 text-sm text-zinc-400"
          >
            Loading...
          </main>
        }
      >
        <HeroSection />
      </Suspense>

      <PortalFooter />
    </div>
  );
}
