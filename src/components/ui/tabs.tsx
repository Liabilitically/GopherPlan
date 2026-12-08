import * as React from "react";
import { cn } from "@/lib/utils";

export function TabsList({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100/80 p-1",
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  active,
  className,
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
}) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex min-h-8.5 cursor-pointer items-center justify-center rounded-md px-3 py-1 text-xs font-semibold transition-all select-none",
        active
          ? "bg-white text-zinc-950 shadow-xs"
          : "text-zinc-600 hover:text-zinc-950",
        className,
      )}
      {...props}
    />
  );
}
