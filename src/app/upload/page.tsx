import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ApasUploadWorkspace } from "@/components/ApasUploadWorkspace";
import { PortalNav } from "@/components/PortalNav";
import { PortalFooter } from "@/components/PortalFooter";
import { SetupNoticeBanner } from "@/components/SetupNoticeBanner";
import { getStudentPortalContext } from "@/lib/student/session";

async function UploadContent() {
  const ctx = await getStudentPortalContext();
  if (ctx.env.isSupabaseConfigured && !ctx.user) {
    redirect("/auth?next=/upload");
  }

  return (
    <>
      <SetupNoticeBanner
        supabaseConfigured={ctx.env.isSupabaseConfigured}
      />
      <PortalNav userEmail={ctx.user?.email} />
      <main id="main-content" className="mx-auto w-full max-w-[64rem] flex-1 px-5 py-8">
        <ApasUploadWorkspace supabaseConfigured={ctx.env.isSupabaseConfigured} />
      </main>
    </>
  );
}

export default function UploadPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<div className="p-8 text-sm text-zinc-500">Loading APAS upload workspace...</div>}>
        <UploadContent />
      </Suspense>
      <PortalFooter />
    </div>
  );
}
