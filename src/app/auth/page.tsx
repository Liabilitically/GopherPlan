import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { AuthForm } from "@/components/AuthForm";
import { PortalFooter } from "@/components/PortalFooter";
import { getEnvStatus } from "@/lib/env";

async function AuthContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ mode?: string; next?: string; error?: string }>;
}) {
  await connection();
  const params = await searchParamsPromise;
  const env = getEnvStatus();
  const mode = params.mode === "signup" ? "signup" : "signin";
  const nextPath = params.next?.startsWith("/") ? params.next : "/onboarding";

  return (
    <AuthForm
      initialMode={mode}
      nextPath={nextPath}
      supabaseConfigured={env.isSupabaseConfigured}
      initialError={params.error ?? null}
    />
  );
}

export default function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; next?: string; error?: string }>;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-[84rem] items-center justify-between px-5 py-3.5">
          <Link href="/" className="flex items-center gap-2.5 no-underline hover:opacity-90">
            <Image
              src="/logo.png"
              alt="GopherPlan logo"
              width={512}
              height={512}
              priority
              className="size-8 rounded-full shrink-0 object-contain"
            />
            <span className="text-xl font-bold tracking-tight text-zinc-950">
              GopherPlan
            </span>
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col justify-center px-5 py-10">
        <Suspense fallback={<div className="h-96 rounded-xl border border-zinc-200 bg-white p-6" />}>
          <AuthContent searchParamsPromise={searchParams} />
        </Suspense>
      </main>

      <PortalFooter />
    </div>
  );
}
