import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/shared/lib/utils";

const variants = cva("ui-badge", { variants: { tone: {
  default: "", blue: "badge-blue", green: "badge-green", amber: "badge-amber",
} }, defaultVariants: { tone: "default" } });

export function Badge({ className, tone, ...props }: ComponentProps<"span"> & VariantProps<typeof variants>) {
  return <span className={cn(variants({ tone }), className)} {...props} />;
}
