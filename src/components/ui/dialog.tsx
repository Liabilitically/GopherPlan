import * as React from "react";
import { cn } from "@/lib/utils";

export function Dialog({
  className,
  children,
  dialogRef,
  ...props
}: React.DialogHTMLAttributes<HTMLDialogElement> & {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
}) {
  return (
    <dialog
      ref={dialogRef}
      className={cn(
        "gp-dialog rounded-xl border border-zinc-200 bg-white text-zinc-950 shadow-xl",
        className,
      )}
      {...props}
    >
      {children}
    </dialog>
  );
}

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 border-b border-zinc-100 bg-zinc-50/70 px-6 py-4",
        className,
      )}
      {...props}
    />
  );
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-end gap-2.5 border-t border-zinc-100 bg-white px-6 py-3.5",
        className,
      )}
      {...props}
    />
  );
}
