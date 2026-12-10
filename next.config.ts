import type { NextConfig } from "next";

const config: NextConfig = {
  // Recorded fixtures and the public study must ship with the serverless functions that read them.
  outputFileTracingIncludes: {
    "/api/audit": ["./fixtures/**/*"],
    "/api/drills": ["./fixtures/**/*"],
    "/findings": ["./study/results.json"],
    "/apps": ["./study/app-index.json"],
    "/judges": ["./study/results.json", "./fixtures/demo-expected.json"],
  },
  poweredByHeader: false,
  devIndicators: false,
};

export default config;
