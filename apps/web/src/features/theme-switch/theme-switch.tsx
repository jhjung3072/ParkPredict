"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "./theme";
import { Button } from "@/shared/ui/button";
import { Tip } from "@/shared/ui/tooltip";

export function ThemeSwitch() {
  const { theme, toggle } = useTheme();
  const label = theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환";
  const Icon = theme === "dark" ? Sun : Moon;
  return <Tip label={label}><Button aria-label={label} size="icon" onClick={toggle}><Icon /></Button></Tip>;
}
