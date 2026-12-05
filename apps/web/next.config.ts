import { resolve } from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@payee-check/config", "@payee-check/ens", "@payee-check/payer-agent"],
  outputFileTracingRoot: resolve(import.meta.dirname, "../.."),
  webpack: (cfg) => {
    cfg.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return cfg;
  },
};

export default config;
