import { BackupSchema, explainZod } from "../domain/schema";
import type { DataSet } from "../domain/types";
import { adoptLegacyContracts } from "../domain/customers";
import { normalizeItem } from "../domain/ops";
import { nowIso } from "../domain/util";

export const BACKUP_VERSION = 1;

export function makeBackup(data: DataSet): string {
  return JSON.stringify({ app: "client-impact-hub", version: BACKUP_VERSION, exportedAt: nowIso(), data }, null, 2);
}

/** Parses and validates a backup file. Throws an Error with a readable message when the file cannot be used. */
export function parseBackup(text: string): DataSet {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON. Choose a backup file exported from Client Impact Hub (Settings, Back up to JSON).");
  }
  // Backups made before customers had their own record: build the records from the contracts.
  const legacy = (raw as { data?: { contracts?: unknown[]; customers?: unknown[] } } | null)?.data;
  if (legacy && Array.isArray(legacy.contracts)) {
    const a = adoptLegacyContracts({ customers: (legacy.customers ?? []) as never, contracts: legacy.contracts as never });
    legacy.customers = a.customers;
    legacy.contracts = a.contracts;
  }
  const res = BackupSchema.safeParse(raw);
  if (!res.success) {
    throw new Error(`This file is not a usable Client Impact Hub backup (${explainZod(res.error)}). Nothing was changed.`);
  }
  if (res.data.version > BACKUP_VERSION) {
    throw new Error("This backup comes from a newer version of Client Impact Hub. Open it with that version.");
  }
  const d = res.data.data as DataSet;
  const ids = new Set(d.items.map((i) => i.id));
  return {
    ...d,
    items: d.items.map((i) => ({ ...normalizeItem(i), updatedAt: i.updatedAt })),
    journal: d.journal.filter((j) => ids.has(j.itemId)),
    actions: d.actions.filter((a) => ids.has(a.itemId)),
    contracts: d.contracts.filter((c) => d.customers.some((k) => k.id === c.customerId)),
  };
}
