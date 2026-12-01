import type { Action } from "./privacy";

type Sdk = ReturnType<typeof import("./browser-sdk").setupBrowser>;
let ready: Sdk | undefined;

export async function startBrowser() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (process.env.NEXT_PUBLIC_SENTRY_ENABLED !== "true" || !dsn) return;
  const { setupBrowser } = await import("./browser-sdk");
  ready = setupBrowser(dsn);
}

export function routeTransition(...args: Parameters<Sdk["captureRouterTransitionStart"]>) {
  if (args[0] === "/analytics") breadcrumb("analytics");
  ready?.captureRouterTransitionStart(...args);
}

export function breadcrumb(action: Action) {
  ready?.addBreadcrumb({ category: "parkpredict.action", message: action });
}

const captured = new WeakSet<Error>();
export function browserError(error: unknown, action: Action) {
  if (!ready || (error instanceof Error && (error.name === "AbortError" || captured.has(error)))) return;
  if (error instanceof Error) captured.add(error);
  ready.captureException(error, { tags: { action } });
}
