import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 cursor-pointer select-none",
  {
    variants: {
      variant: {
        default:
          "bg-[#6d001f] text-white shadow-xs hover:bg-[#520017] active:translate-y-px",
        destructive:
          "bg-[#bc4b51] text-white shadow-xs hover:bg-[#9f3b41] active:translate-y-px",
        outline:
          "border border-zinc-300 bg-white text-zinc-900 shadow-xs hover:bg-zinc-50 hover:text-zinc-900",
        "outline-destructive":
          "border border-[#bc4b51]/45 bg-white text-[#872429] shadow-xs hover:bg-[#bc4b51]/10 hover:border-[#bc4b51]/70",
        "outline-locked":
          "border border-[#d4be4c] bg-[#f4e285]/35 text-[#594908] shadow-xs hover:bg-[#f4e285]/55",
        "outline-success":
          "border border-[#8cb369]/70 bg-[#8cb369]/18 text-[#354e1d] shadow-xs hover:bg-[#8cb369]/28",
        secondary:
          "bg-zinc-100 text-zinc-900 shadow-xs hover:bg-zinc-200/80",
        ghost: "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900",
        link: "text-[#6d001f] underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-10 px-4 py-2",
        sm: "min-h-8.5 rounded-md px-3 text-xs",
        xs: "min-h-7 rounded px-2 text-xs",
        lg: "min-h-11 rounded-md px-6 text-sm font-semibold",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => {
    return (
      <button
        type={type}
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
