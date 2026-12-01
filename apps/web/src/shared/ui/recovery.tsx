"use client";

import { Component, useEffect, type ReactNode } from "react";
import { breadcrumb, browserError } from "@/shared/telemetry/browser";
import { Button } from "./button";

export function Recovery({ text, retry }: { text: string; retry: () => void }) {
  return <section className="workspace-recovery" role="alert">
    <p>{text}</p>
    <Button variant="outline" size="small" onClick={() => { breadcrumb("retry"); retry(); }}>다시 시도</Button>
  </section>;
}

export function RouteRecovery({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    if (!error.digest) browserError(error, "render");
  }, [error]);
  return <main><Recovery retry={retry} text="화면을 불러오지 못했습니다. 다시 시도해 주세요." /></main>;
}

export class PanelBoundary extends Component<{ children: ReactNode; text: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { browserError(error, "render"); }

  render() {
    if (!this.state.failed) return this.props.children;
    return <Recovery text={this.props.text} retry={() => this.setState({ failed: false })} />;
  }
}
