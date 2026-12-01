import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false,
  devIndicators: false,
  logging: { incomingRequests: { ignore: [/\/api\/v1\/places\/search/, /\/api\/v1\/parking-lots\/nearby/, /[?&](?:mode=radius|name=|address=)/] } },
  turbopack: {
    rules: {
      "globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default async function config(): Promise<NextConfig> {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  const active = process.env.PARKPREDICT_SENTRY_ENABLED === "true" && Boolean(dsn);
  const upload = process.env.PARKPREDICT_SENTRY_UPLOAD === "true";
  const rate = Number(process.env.SENTRY_TRACES_SAMPLE_RATE || "0.1");
  const release = process.env.SENTRY_RELEASE || "parkpredict-web@local";
  const configured = {
    ...nextConfig,
    env: {
      NEXT_PUBLIC_SENTRY_ENABLED: String(active),
      NEXT_PUBLIC_SENTRY_DSN: active ? dsn ?? "" : "",
      NEXT_PUBLIC_SENTRY_RELEASE: release,
      NEXT_PUBLIC_SENTRY_ENVIRONMENT: process.env.SENTRY_ENVIRONMENT || "local",
      NEXT_PUBLIC_SENTRY_SAMPLE_RATE: String(Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : 0.1),
    },
  };
  if (!active) return configured;
  const { withSentryConfig } = await import("@sentry/nextjs/config");
  return withSentryConfig(configured, {
    telemetry: false, silent: !upload,
    org: upload ? process.env.SENTRY_ORG : undefined, project: upload ? process.env.SENTRY_PROJECT : undefined,
    authToken: upload ? process.env.SENTRY_AUTH_TOKEN : undefined,
    sentryUrl: upload ? process.env.SENTRY_URL : undefined,
    release: { name: release, create: upload, finalize: upload, setCommits: false },
    errorHandler(error) { if (upload) throw error; },
    sourcemaps: { disable: !upload, delete: true },
    bundleSizeOptimizations: { excludeDebugStatements: true },
  });
}
