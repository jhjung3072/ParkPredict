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

export default nextConfig;
