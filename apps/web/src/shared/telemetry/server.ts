import * as Sentry from "@sentry/nextjs";
import { beforeSendSpan, privacy, safeTransport } from "./privacy";
import { safeSamplingField } from "./routes";

export function startServer() {
  Sentry.init({
    ...privacy, beforeSendSpan: Sentry.withStaticSpan(beforeSendSpan), dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
    transport: safeTransport(Sentry.makeNodeTransport),
    integrations: defaults => defaults.filter(value => !["Console", "HttpContext", "RequestData", "LaunchDarkly"].includes(value.name)),
    tracePropagationTargets: [],
    tracesSampler: ({ inheritOrSampleWith }) => inheritOrSampleWith(Number(process.env.NEXT_PUBLIC_SENTRY_SAMPLE_RATE ?? "0.1")),
  });
}

export const captureRequestError = Sentry.captureRequestError;

export function traceHeaders(method: string, route: string) {
  const span = Sentry.getActiveSpan();
  if (span && (method === "GET" || method === "POST")) Sentry.getRootSpan(span).updateName(method + " " + route);
  const data = Sentry.getTraceData();
  const baggage = data.baggage?.split(",").map(value => value.trim()).filter(value => {
    const [key, field] = value.split("=");
    return key.startsWith("sentry-") && safeSamplingField(key.slice(7), field);
  }).join(",");
  return data["sentry-trace"] ? {
    "sentry-trace": data["sentry-trace"],
    ...(baggage ? { baggage } : {}),
  } : {};
}

export function relayFailure(error: unknown) {
  Sentry.captureException(error, { tags: { action: "bff-unavailable" } });
}
