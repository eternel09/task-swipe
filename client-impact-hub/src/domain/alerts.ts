import { isOpen } from "./lifecycle";
import type { Item, JournalEntry } from "./types";
import { dayOf, daysBetween, isoDay } from "./util";

export const ALERT_KINDS = [
  "Overdue",
  "No target date",
  "No accountable",
  "Stale",
  "Critical not escalated",
  "Priority mismatch",
  "To classify",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const ALERT_HELP: Record<AlertKind, string> = {
  Overdue: "The target date has passed.",
  "No target date": "No target date is set.",
  "No accountable": "No named person is accountable.",
  Stale: "No journal entry within the stale threshold.",
  "Critical not escalated": "Priority is Critical but attention is not Immediate escalation.",
  "Priority mismatch": "High priority already escalated. Consider raising it to Critical.",
  "To classify": "Priority, attention or nature of impact is not set.",
};

export function lastActivityDay(item: Item, journal: JournalEntry[]): string {
  let last = dayOf(item.createdAt);
  for (const j of journal) if (j.itemId === item.id && dayOf(j.date) > last) last = dayOf(j.date);
  return last;
}

export interface AlertContext {
  journal: JournalEntry[];
  staleDays: number;
  today?: string;
}

/** Alerts only concern items that are not closed. */
export function alertsFor(item: Item, ctx: AlertContext): AlertKind[] {
  if (!isOpen(item)) return [];
  const today = ctx.today ?? isoDay();
  const out: AlertKind[] = [];
  if (!item.targetDate) out.push("No target date");
  else if (dayOf(item.targetDate) < today) out.push("Overdue");
  if (!item.accountable) out.push("No accountable");
  if (daysBetween(lastActivityDay(item, ctx.journal), today) > ctx.staleDays) out.push("Stale");
  if (item.priority === "Critical" && item.attention !== "Immediate escalation") out.push("Critical not escalated");
  if (item.priority === "High" && item.attention === "Immediate escalation") out.push("Priority mismatch");
  if (!item.priority || !item.attention || !item.impactNature) out.push("To classify");
  return out;
}

export function alertIndex(items: Item[], ctx: AlertContext): Map<string, AlertKind[]> {
  const byItem = new Map<string, JournalEntry[]>();
  for (const j of ctx.journal) {
    const l = byItem.get(j.itemId);
    if (l) l.push(j);
    else byItem.set(j.itemId, [j]);
  }
  const m = new Map<string, AlertKind[]>();
  for (const it of items) m.set(it.id, alertsFor(it, { ...ctx, journal: byItem.get(it.id) ?? [] }));
  return m;
}
