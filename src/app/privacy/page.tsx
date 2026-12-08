import Link from "next/link";
import { Suspense } from "react";
import { BookOpenCheck } from "lucide-react";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { getStudentPortalContext } from "@/lib/student/session";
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
            <Link href="/" className="flex items-center gap-2 text-[#7a0019] no-underline">
              <span className="flex size-8 items-center justify-center rounded-lg bg-[#7a0019]/10 text-[#7a0019]">
                <BookOpenCheck className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="font-editorial text-xl font-semibold text-zinc-950">Gradpath</span>
            </Link>
            <Link
              href="/auth"
              className="inline-flex min-h-9 items-center rounded-md border border-zinc-300 bg-white px-3.5 py-1.5 text-sm font-medium text-zinc-900 no-underline hover:bg-zinc-50"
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
                Gradpath never asks for or stores MyU university credentials or connects directly to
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
                <Link href="/settings" className="text-[#7a0019] underline">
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
