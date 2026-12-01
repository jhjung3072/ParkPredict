"use client";

import { RouteRecovery } from "@/shared/ui/recovery";
import "./globals.css";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="ko"><body><RouteRecovery error={error} retry={reset} /></body></html>;
}
