// Headless pay-by-name flow: prepare() then submit(). Built in PER-187.
import { loadConfig } from "@payee-check/config";

const { deployment } = loadConfig();
console.log(`payer-agent: not built yet (PER-187). Settlement: ${deployment.contracts.settlement ?? "unset"}`);
