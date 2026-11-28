"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/shared/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="workspace-loading">
    <TriangleAlert aria-hidden="true" /><h1>탐색 화면을 불러올 수 없습니다</h1>
    <Button onClick={reset}>다시 열기</Button>
  </main>;
}
