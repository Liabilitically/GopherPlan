"use client";

import { useId } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Compact "(i)" info button backed by a native light-dismiss popover so
 * secondary guidance remains out of the way until inspected.
 */
export function InfoTip({
  label,
  title,
  children,
  className,
}: {
  label: string;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const popoverId = useId();

  return (
    <span className={cn("inline-flex items-center", className)}>
      <button
        type="button"
        popoverTarget={popoverId}
        popoverTargetAction="toggle"
        aria-label={label}
        title={label}
        className="inline-flex size-6 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <div
        id={popoverId}
        popover="auto"
        className="gp-info-popover text-start font-sans font-normal"
      >
        {title ? (
          <p className="font-semibold text-zinc-900 mb-1">{title}</p>
        ) : null}
        <div className="space-y-1 text-zinc-600">{children}</div>
      </div>
    </span>
  );
}
