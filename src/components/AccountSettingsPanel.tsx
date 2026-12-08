"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Trash2, Shield, AlertCircle } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function AccountSettingsPanel({
  email,
  supabaseConfigured,
  latestReport,
}: {
  email: string | null;
  supabaseConfigured: boolean;
  latestReport: {
    fileName: string;
    uploadedAt: string;
  } | null;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignOut = async () => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  const handleDeleteAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to delete account data.");
        setBusy(false);
        return;
      }
      router.push("/?deleted=1");
      router.refresh();
    } catch {
      setError("Network error while deleting account.");
      setBusy(false);
    } finally {
      setConfirmOpen(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
          <div className="space-y-1">
            <CardTitle className="font-editorial text-xl">
              Account &amp; Session
            </CardTitle>
            <CardDescription className="text-xs">
              Signed in as <strong className="text-zinc-950">{email ?? "Not signed in"}</strong>
            </CardDescription>
          </div>
          <Button
            variant="outline"
            disabled={!supabaseConfigured || !email}
            onClick={handleSignOut}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign Out</span>
          </Button>
        </CardHeader>

        <CardContent className="pt-4">
          <dl className="grid gap-4 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-xs text-zinc-500">Latest APAS Report</dt>
              <dd className="font-medium text-zinc-950 mt-0.5">
                {latestReport ? latestReport.fileName : "None uploaded yet"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">APAS Parsing Engine</dt>
              <dd className="font-medium text-zinc-950 mt-0.5">
                {latestReport ? "Deterministic PDF parser" : "N/A"}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2 text-[#354e1d]">
            <Shield className="h-5 w-5" aria-hidden="true" />
            <CardTitle className="font-editorial text-xl">
              Privacy &amp; Data Handling Commitments
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="space-y-1.5 text-sm text-zinc-600 list-disc ps-5 max-w-[68ch]">
            <li>
              Gradpath never requests or stores MyU university credentials or connects directly to
              university student portals.
            </li>
            <li>
              Only extracted academic course records, credit totals, and degree plans are retained—your
              raw PDF binary is not stored permanently, and student names, IDs, and advisor names are
              redacted during deterministic PDF parsing.
            </li>
            <li>
              Your profile, courses, audits, and graduation plans are protected by PostgreSQL
              Row-Level Security (<code className="font-code text-xs text-zinc-900">auth.uid() = user_id</code>).
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card className="border-[#bc4b51]/50">
        <CardHeader className="pb-2">
          <CardTitle className="font-editorial text-xl text-[#872429]">
            Delete Account &amp; Academic Data
          </CardTitle>
          <CardDescription className="max-w-[65ch]">
            Permanently remove your student profile, imported APAS audit summaries, course records,
            and saved graduation plans. This action cannot be undone.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div>
            <Button
              variant="destructive"
              disabled={busy || !supabaseConfigured || !email}
              onClick={() => setConfirmOpen(true)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? "Deleting..." : "Delete My Account & Data"}</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete all Gradpath data and account?"
        description="All parsed APAS audits, course records, preferences, and graduation plans will be permanently deleted."
        confirmLabel="Yes, Delete Everything"
        destructive
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
