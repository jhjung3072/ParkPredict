import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/shared/lib/utils";

const variants = cva("ui-button", {
  variants: { variant: { solid: "ui-solid", ghost: "ui-ghost", outline: "ui-outline" },
    size: { regular: "", icon: "ui-icon", small: "ui-small" } },
  defaultVariants: { variant: "outline", size: "regular" },
});

export function Button({ variant, size, className, type = "button", ...props }:
  ComponentProps<"button"> & VariantProps<typeof variants>) {
  return <button type={type} className={cn(variants({ variant, size }), className)} {...props} />;
}
