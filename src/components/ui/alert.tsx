import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "relative w-full rounded-lg border px-4 py-3 text-sm flex items-start gap-3",
  {
    variants: {
      variant: {
        default: "border-zinc-200/90 bg-zinc-50/60 text-zinc-900",
        destructive: "border-[#bc4b51]/50 bg-[#bc4b51]/12 text-[#721f24]",
        warning: "border-[#f4a259]/75 bg-[#f4a259]/20 text-[#6c3608]",
        success: "border-[#8cb369]/65 bg-[#8cb369]/16 text-[#2d4319]",
        info: "border-[#5b8e7d]/55 bg-[#5b8e7d]/14 text-[#1e3d33]",
        locked: "border-[#d4be4c] bg-[#f4e285]/32 text-[#4e4008]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return <div className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("font-semibold leading-snug", className)} {...props} />;
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("text-xs opacity-90 leading-relaxed", className)} {...props} />;
}
