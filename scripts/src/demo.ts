import { loadConfig } from "@payee-check/config";

const { deployment } = loadConfig();
console.error(`No demo cases yet (PER-188). Chain ${deployment.chainId}.`);
process.exit(1);
