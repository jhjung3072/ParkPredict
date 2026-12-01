import {
  addBreadcrumb, captureException, captureRouterTransitionStart, init, makeFetchTransport, withStaticSpan,
} from "@sentry/nextjs";
import { beforeSendSpan, privacy, safeTransport } from "./privacy";
import { traceTargets } from "./routes";

export function setupBrowser(dsn: string) {
  init({
    ...privacy, beforeSendSpan: withStaticSpan(beforeSendSpan), dsn,
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
    transport: safeTransport(makeFetchTransport),
    integrations: defaults => defaults.filter(value =>
      !["Breadcrumbs", "BrowserSession", "Replay", "HttpContext", "Feedback", "CaptureConsole"].includes(value.name)),
    tracePropagationTargets: traceTargets(window.location.origin),
    tracesSampler: ({ inheritOrSampleWith }) => inheritOrSampleWith(Number(process.env.NEXT_PUBLIC_SENTRY_SAMPLE_RATE ?? "0.1")),
  });
  return { addBreadcrumb, captureException, captureRouterTransitionStart };
}
