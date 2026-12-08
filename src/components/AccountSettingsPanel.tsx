"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, AlertCircle } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function AccountSettingsPanel({
  email,
  supabaseConfigured,
}: {
  email: string | null;
  supabaseConfigured: boolean;
  latestReport?: {
    fileName: string;
    uploadedAt: string;
  } | null;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <>
      <Card className="border-[#bc4b51]/50">
        <CardHeader className="pb-2">
          <CardTitle className="font-editorial text-xl text-[#872429]">
            Delete Account &amp; Data
          </CardTitle>
          <CardDescription className="max-w-[65ch]">
            Permanently remove your profile, imported APAS courses, preferences, and graduation
            plans. This action cannot be undone.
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
        title="Delete all GopherPlan data and account?"
        description="All parsed APAS audits, course records, preferences, and graduation plans will be permanently deleted."
        confirmLabel="Delete Everything"
        destructive
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
