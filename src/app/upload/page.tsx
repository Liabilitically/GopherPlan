import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ApasUploadWorkspace } from "@/components/ApasUploadWorkspace";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { getCseMajorSummary } from "@/data/cse-majors";
import { getStudentPortalContext } from "@/lib/student/session";

async function UploadContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ slot?: string }>;
}) {
  const [ctx, params] = await Promise.all([getStudentPortalContext(), searchParamsPromise]);
  if (ctx.env.isSupabaseConfigured && !ctx.user) {
    redirect("/auth?next=/upload");
  }

  const primaryMajor = getCseMajorSummary(ctx.programCode);
  const secondaryMajor = ctx.secondaryProgramCode
    ? getCseMajorSummary(ctx.secondaryProgramCode)
    : null;
  const focusedSlot =
    params.slot === "secondary"
      ? "secondary"
      : params.slot === "primary"
        ? "primary"
        : null;

  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <PortalNav userEmail={ctx.user?.email} />
      <main id="main-content" className="mx-auto w-full max-w-[74rem] flex-1 px-5 py-8">
        <ApasUploadWorkspace
          supabaseConfigured={ctx.env.isSupabaseConfigured}
          primaryProgramName={primaryMajor.displayName}
          secondaryProgramName={secondaryMajor?.displayName ?? null}
          focusedSlot={focusedSlot}
          initialPrimaryReport={
            ctx.primaryReport
              ? {
                  fileName: ctx.primaryReport.file_name,
                  uploadedAt: ctx.primaryReport.uploaded_at,
                  parsedProgram: ctx.primaryReport.parsed_program,
                }
              : null
          }
          initialSecondaryReport={
            ctx.secondaryReport
              ? {
                  fileName: ctx.secondaryReport.file_name,
                  uploadedAt: ctx.secondaryReport.uploaded_at,
                  parsedProgram: ctx.secondaryReport.parsed_program,
                }
              : null
          }
        />
      </main>
    </>
  );
}

export default function UploadPage({
  searchParams,
}: {
  searchParams: Promise<{ slot?: string }>;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="p-8 text-sm text-zinc-500">Loading APAS upload workspace...</div>}>
        <UploadContent searchParamsPromise={searchParams} />
      </Suspense>
      <PortalFooter />
    </div>
  );
}
