import { join } from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: join(process.cwd(), "..", ".."),
  transpilePackages: [
    "@invoice/ai",
    "@invoice/domain",
    "@invoice/infra",
    "@invoice/processing",
    "@invoice/services",
  ],
};

export default nextConfig;
