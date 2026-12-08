import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { getStudentPortalContext } from "@/lib/student/session";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

async function PrivacyContent() {
  const ctx = await getStudentPortalContext();

  return (
    <>
      {ctx.user ? (
        <PortalNav userEmail={ctx.user.email} />
      ) : (
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-[84rem] items-center justify-between px-5 py-3">
            <Link href="/" className="flex items-center gap-2.5 no-underline hover:opacity-90">
              <Image
                src="/logo.png"
                alt="GopherPlan logo"
                width={512}
                height={512}
                priority
                className="size-8 rounded-full shrink-0 object-contain"
              />
              <span className="text-xl font-bold tracking-tight text-zinc-950">GopherPlan</span>
            </Link>
            <Link
              href="/auth"
              className={`${buttonVariants({ variant: "outline", size: "sm" })} no-underline`}
            >
              Sign In
            </Link>
          </div>
        </header>
      )}

      <main id="main-content" className="mx-auto w-full max-w-[52rem] flex-1 px-5 py-8 space-y-6">
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-950">
          Privacy Policy
        </h1>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="font-editorial text-lg">Data Handling &amp; Security</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm text-zinc-600 list-disc ps-5">
              <li>
                GopherPlan never asks for or stores MyU university credentials or connects directly to
                university portals.
              </li>
              <li>
                Uploaded APAS PDFs are parsed deterministically on the server without third-party
                AI APIs. Raw PDFs are not kept, and student names, IDs, and advisor names are
                stripped during parsing.
              </li>
              <li>
                Only your account email, planning preferences, parsed course records, and saved
                graduation plans are stored, isolated by PostgreSQL Row-Level Security.
              </li>
              <li>
                You can permanently delete your account and all stored academic records anytime from{" "}
                <Link href="/settings" className="text-[#6d001f] underline">
                  Account Settings
                </Link>
                .
              </li>
            </ul>
          </CardContent>
        </Card>
      </main>
    </>
  );
}

export default function PrivacyPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="p-8 text-sm text-zinc-500">Loading privacy policy...</div>}>
        <PrivacyContent />
      </Suspense>
      <PortalFooter />
    </div>
  );
}
