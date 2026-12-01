import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PUBLIC_SENTRY_ENABLED === "true") {
    const { startServer } = await import("@/shared/telemetry/server");
    startServer();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PUBLIC_SENTRY_ENABLED !== "true") return;
  const { captureRequestError } = await import("@/shared/telemetry/server");
  captureRequestError(...args);
};
