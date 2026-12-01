import { routeTransition, startBrowser } from "@/shared/telemetry/browser";

export const onRouterTransitionStart = routeTransition;
if (process.env.NEXT_PUBLIC_SENTRY_ENABLED === "true") void startBrowser().catch(() => undefined);
