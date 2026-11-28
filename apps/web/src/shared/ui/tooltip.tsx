"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import type { ReactElement } from "react";

export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return <Tooltip.Provider delayDuration={450}>{children}</Tooltip.Provider>;
}

export function Tip({ label, children }: { label: string; children: ReactElement }) {
  return <Tooltip.Root><Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
    <Tooltip.Portal><Tooltip.Content className="ui-tooltip" sideOffset={7}>{label}</Tooltip.Content></Tooltip.Portal>
  </Tooltip.Root>;
}
