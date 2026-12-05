import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDeployment, type Deployment } from "./deployment.js";
import { parseEnv, type Env } from "./env.js";

export * from "./deployment.js";
export * from "./env.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export function deploymentPath(chain: string): string {
  return resolve(repoRoot, "deployments", `${chain}.json`);
}

export function loadDeployment(chain: string): Deployment {
  const raw = readFileSync(deploymentPath(chain), "utf8");
  return parseDeployment(JSON.parse(raw));
}

/** Validates and writes the deployment file. Used by setup scripts only. */
export function saveDeployment(chain: string, deployment: Deployment): void {
  const valid = parseDeployment(deployment);
  writeFileSync(deploymentPath(chain), `${JSON.stringify(valid, null, 2)}\n`);
}

export function loadConfig(source: Record<string, string | undefined> = process.env): {
  env: Env;
  deployment: Deployment;
} {
  const env = parseEnv(source);
  return { env, deployment: loadDeployment(env.CHAIN) };
}
