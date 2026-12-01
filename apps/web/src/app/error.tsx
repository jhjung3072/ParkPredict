"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { breadcrumb, browserError } from "@/shared/telemetry/browser";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (!error.digest) browserError(error, "render");
  }, [error]);
  return <main className="workspace-loading">
    <TriangleAlert aria-hidden="true" /><h1>탐색 화면을 불러올 수 없습니다</h1>
    <Button onClick={() => { breadcrumb("retry"); reset(); }}>다시 열기</Button>
  </main>;
}
