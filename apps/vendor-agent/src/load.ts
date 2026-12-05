import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type InvoiceRecord, parseInvoiceRecords } from "./invoices.js";

export const invoicesPath = resolve(import.meta.dirname, "../data/invoices.json");

export function loadInvoiceRecords(path = invoicesPath): InvoiceRecord[] {
  return parseInvoiceRecords(JSON.parse(readFileSync(path, "utf8")));
}
