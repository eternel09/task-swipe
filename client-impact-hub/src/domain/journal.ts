import type { Item, JournalEntry } from "./types";
import { fmtDate, nowIso, uid } from "./util";

type Tracked = { key: keyof Item; label: string; fmt?: (v: unknown) => string };

/** Key fields: any change is written to the journal automatically. */
const TRACKED: Tracked[] = [
  { key: "priority", label: "Priority" },
  { key: "attention", label: "Attention" },
  { key: "stage", label: "Stage" },
  { key: "leadTeam", label: "Owner" },
  { key: "accountable", label: "Accountable" },
  { key: "targetDate", label: "Target date", fmt: (v) => fmtDate(String(v), true) },
];

export function describeChanges(before: Item, after: Item): string[] {
  const out: string[] = [];
  for (const { key, label, fmt } of TRACKED) {
    const a = before[key] as string | undefined;
    const b = after[key] as string | undefined;
    if ((a ?? "") === (b ?? "")) continue;
    const show = (v: string | undefined) => (v ? (fmt ? fmt(v) : v) : "not set");
    if (!a) out.push(`${label} set to ${show(b)}`);
    else if (!b) out.push(`${label} cleared (was ${show(a)})`);
    else out.push(`${label} changed from ${show(a)} to ${show(b)}`);
  }
  if ((before.holdReason ?? "") !== (after.holdReason ?? "")) {
    if (after.holdReason) out.push(`Put on hold: ${after.holdReason}`);
    else out.push("Hold released");
  }
  return out;
}

export function changeEntries(before: Item, after: Item, date = nowIso()): JournalEntry[] {
  return describeChanges(before, after).map((text) => ({
    id: uid(),
    itemId: after.id,
    date,
    author: "System",
    kind: "Update" as const,
    text,
  }));
}
