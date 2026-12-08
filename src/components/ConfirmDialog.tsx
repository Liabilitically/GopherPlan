"use client";

import { useEffect, useRef } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    const handleClose = () => {
      const rv = dlg.returnValue;
      dlg.returnValue = "";
      if (rv === "confirm") {
        onConfirm();
      } else {
        onCancel();
      }
    };

    const handleCancel = (e: Event) => {
      e.preventDefault();
      dlg.close("cancel");
    };

    dlg.addEventListener("close", handleClose);
    dlg.addEventListener("cancel", handleCancel);
    return () => {
      dlg.removeEventListener("close", handleClose);
      dlg.removeEventListener("cancel", handleCancel);
    };
  }, [onConfirm, onCancel]);

  return (
    <Dialog
      dialogRef={dialogRef}
      aria-labelledby="gp-confirm-title"
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="p-6 space-y-4">
        <h1 id="gp-confirm-title" className="font-editorial text-xl font-semibold text-zinc-950">
          {title}
        </h1>
        <p className="text-sm text-zinc-600 max-w-[55ch]">{description}</p>
        <form method="dialog" className="flex flex-wrap justify-end gap-2.5 pt-2">
          <Button value="cancel" type="submit" variant="outline" autoFocus>
            {cancelLabel}
          </Button>
          <Button
            value="confirm"
            type="submit"
            variant={destructive ? "destructive" : "default"}
          >
            {confirmLabel}
          </Button>
        </form>
      </div>
    </Dialog>
  );
}
