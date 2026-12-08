import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "border-zinc-200/90 bg-zinc-100/80 text-zinc-800",
        secondary: "border-zinc-200/80 bg-zinc-50 text-zinc-600",
        outline: "border-zinc-200 bg-white text-zinc-700",
        complete: "border-[#8cb369]/70 bg-[#8cb369]/18 text-[#354e1d]",
        progress: "border-[#5b8e7d]/60 bg-[#5b8e7d]/15 text-[#24473c]",
        partial: "border-[#f4a259]/80 bg-[#f4a259]/22 text-[#7c3e08]",
        locked: "border-[#d4be4c] bg-[#f4e285]/38 text-[#594908]",
        outstanding: "border-[#bc4b51]/55 bg-[#bc4b51]/14 text-[#872429]",
        requirement: "border-zinc-200/90 bg-zinc-100/75 text-zinc-700",
        brand: "border-[#7a0019]/25 bg-[#7a0019]/10 text-[#7a0019]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
