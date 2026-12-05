// MCP server for billing.<vendor>: get_invoice and invoice_status. Built in PER-186.
import { loadConfig } from "@payee-check/config";

const { deployment } = loadConfig();
console.log(`vendor-agent: not built yet (PER-186). Billing name: ${deployment.names.billing ?? "unset"}`);
