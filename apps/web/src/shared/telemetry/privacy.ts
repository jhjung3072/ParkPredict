import type { BrowserOptions } from "@sentry/nextjs";
import { operationName, safeSamplingField } from "./routes";

type BeforeSend = NonNullable<BrowserOptions["beforeSend"]>;
type BeforeTransaction = NonNullable<BrowserOptions["beforeSendTransaction"]>;
type BeforeBreadcrumb = NonNullable<BrowserOptions["beforeBreadcrumb"]>;
type Span = NonNullable<Parameters<BeforeTransaction>[0]["spans"]>[number];

export const actions = [
  "search", "selection", "availability", "fees", "recommendation", "comparison", "analytics",
  "map-style", "map-init", "retry", "api-final", "render", "bff-unavailable",
] as const;
export type Action = (typeof actions)[number];
const actionSet = new Set<string>(actions);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export const beforeBreadcrumb: BeforeBreadcrumb = crumb => {
  if (crumb.category !== "parkpredict.action" || !actionSet.has(crumb.message ?? "")) return null;
  return { category: crumb.category, message: crumb.message, timestamp: crumb.timestamp, level: "info" };
};

function codeFile(value: string | undefined): string | undefined {
  return value?.replaceAll("\\", "/").match(
    /(?:^|\/)((?:_next\/static|\.next\/server|src)\/[a-zA-Z0-9_./()@%+\-[\]]{1,220}\.(?:[mc]?js|tsx?))(?=[?#]|$)/,
  )?.[1];
}

function traceOnly(source: Parameters<BeforeTransaction>[0]["contexts"]) {
  const trace = source?.trace;
  if (!trace) return undefined;
  const { trace_id, span_id, parent_span_id, status, op } = trace;
  return { trace: { trace_id, span_id, parent_span_id, status, op } };
}

function tagsOnly(tags: Parameters<BeforeSend>[0]["tags"]) {
  const tagsOut: Record<string, string> = {};
  if (typeof tags?.action === "string" && actionSet.has(tags.action)) tagsOut.action = tags.action;
  if (typeof tags?.request_id === "string" && uuid.test(tags.request_id)) tagsOut.request_id = tags.request_id;
  return tagsOut;
}

function breadcrumbsOnly(crumbs: Parameters<BeforeSend>[0]["breadcrumbs"]) {
  return crumbs?.slice(-16).flatMap(crumb => {
    const allowed = beforeBreadcrumb(crumb, {});
    return allowed ? [allowed] : [];
  });
}

export const beforeSend: BeforeSend = (event, hint) => {
  const original = hint.originalException;
  if ((original !== null && typeof original === "object" && "name" in original && original.name === "AbortError")
    || event.exception?.values?.some(value => value.type === "AbortError")) return null;
  const values = event.exception?.values?.slice(-5).map(exception => ({
    type: /^[A-Za-z][A-Za-z0-9.$_]{0,79}$/.test(exception.type ?? "") ? exception.type : "Error",
    value: "ParkPredict error",
    mechanism: exception.mechanism ? { type: exception.mechanism.type, handled: exception.mechanism.handled } : undefined,
    stacktrace: { frames: exception.stacktrace?.frames?.slice(-50).map(frame => ({
      filename: codeFile(frame.filename), abs_path: codeFile(frame.abs_path ?? frame.filename),
      lineno: frame.lineno, colno: frame.colno, in_app: frame.in_app,
      function: /^[\w.$<> [\]-]{1,100}$/.test(frame.function ?? "") ? frame.function : undefined,
    })) },
  }));
  const images = event.debug_meta?.images?.flatMap(image => {
    const code = "code_file" in image ? codeFile(image.code_file) : undefined;
    return code && "debug_id" in image && uuid.test(image.debug_id)
      ? [{ type: "sourcemap" as const, debug_id: image.debug_id, code_file: code }] : [];
  });
  return {
    type: event.type, event_id: event.event_id, platform: event.platform, timestamp: event.timestamp, release: event.release,
    environment: event.environment, level: event.level, transaction: operationName(event.transaction),
    exception: { values }, contexts: traceOnly(event.contexts), tags: tagsOnly(event.tags),
    debug_meta: images?.length ? { images } : undefined, breadcrumbs: breadcrumbsOnly(event.breadcrumbs),
  };
};

export function beforeSendSpan(span: Span): Span {
  const { trace_id, span_id, parent_span_id, start_timestamp, timestamp, op, status, origin } = span;
  return {
    trace_id, span_id, parent_span_id, start_timestamp, timestamp, op, status, origin,
    description: operationName(span.description), data: {
      ...(typeof span.data?.["http.response.status_code"] === "number"
        ? { "http.response.status_code": span.data["http.response.status_code"] } : {}),
    },
  };
}

export const beforeSendTransaction: BeforeTransaction = event => ({
  type: "transaction", event_id: event.event_id, platform: event.platform, environment: event.environment,
  release: event.release, start_timestamp: event.start_timestamp, timestamp: event.timestamp,
  transaction: operationName(event.transaction), transaction_info: { source: "custom" },
  contexts: traceOnly(event.contexts), tags: tagsOnly(event.tags),
  spans: event.spans?.map(beforeSendSpan), breadcrumbs: breadcrumbsOnly(event.breadcrumbs),
  measurements: Object.fromEntries(Object.entries(event.measurements ?? {})
    .filter(([key, entry]) => ["lcp", "cls", "inp", "fcp", "ttfb", "fid"].includes(key) && Number.isFinite(entry.value))
    .map(([key, { value, unit }]) => [key, { value, unit }])),
});

type TransportFactory = NonNullable<BrowserOptions["transport"]>;
export function safeTransport(factory: TransportFactory): TransportFactory {
  return options => {
    const transport = factory(options);
    return {
      flush: timeout => transport.flush(timeout),
      send: envelope => {
        const [header, items] = envelope;
        if (!items.every(([item]) => item.type === "event" || item.type === "transaction")) return Promise.resolve({});
        const trace = typeof header.trace === "object" && header.trace !== null ? header.trace : {};
        const safeTrace = Object.fromEntries(Object.entries(trace).filter(([key, value]) => safeSamplingField(key, value)));
        return transport.send([{ event_id: header.event_id, sent_at: header.sent_at, trace: safeTrace }, items] as typeof envelope);
      },
    };
  };
}

export const privacy = {
  sendDefaultPii: false, maxBreadcrumbs: 16, sendClientReports: false, enableLogs: false,
  traceLifecycle: "static" as const, beforeSend, beforeSendTransaction, beforeBreadcrumb,
};
