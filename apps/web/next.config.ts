import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@payee-check/config", "@payee-check/ens"],
};

export default config;
