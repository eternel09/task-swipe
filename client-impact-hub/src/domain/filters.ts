import type { AlertKind } from "./alerts";
import { clientsLabel, ownerLabel, priRank, attRank } from "./metrics";
import { STATUSES, type Item, type JournalEntry, type PortfolioFilters } from "./types";
import { normKey } from "./util";

export const ANY_ALERT = "Any alert";

export function applyFilters(items: Item[], f: PortfolioFilters, alerts: Map<string, AlertKind[]>, journal: JournalEntry[]): Item[] {
  const q = normKey(f.search ?? "");
  let notes: Map<string, string> | null = null;
  if (q) {
    notes = new Map();
    for (const j of journal) notes.set(j.itemId, `${notes.get(j.itemId) ?? ""} ${j.text}`);
  }
  return items.filter((i) => {
    if (f.domain && i.domain !== f.domain) return false;
    if (f.type && i.type !== f.type) return false;
    if (f.priority && (i.priority ?? "Not set") !== f.priority) return false;
    if (f.attention && (i.attention ?? "Not set") !== f.attention) return false;
    if (f.status === "All open" ? i.status === "Closed" : f.status && i.status !== f.status) return false;
    if (f.team && !i.involvedTeams.includes(f.team) && i.leadTeam !== f.team) return false;
    if (f.product && i.product !== f.product) return false;
    if (f.client && !i.clients.includes(f.client)) return false;
    if (f.alert) {
      const a = alerts.get(i.id) ?? [];
      if (f.alert === ANY_ALERT ? !a.length : !a.includes(f.alert as AlertKind)) return false;
    }
    if (q) {
      const hay = normKey([`#${i.ref}`, i.title, i.shortTitle, i.clients.join(" "), i.request, i.executiveSummary, i.excoAsk, i.crRefs.join(" "), i.product, i.accountable, i.leadTeam, i.stage, notes?.get(i.id)].filter(Boolean).join(" "));
      if (!q.split(" ").every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

export type SortKey = "ref" | "title" | "domain" | "type" | "stage" | "status" | "priority" | "attention" | "owner" | "accountable" | "targetDate" | "product" | "impact" | "alerts" | "updated";

export function sortItems(items: Item[], key: SortKey, dir: 1 | -1, alerts: Map<string, AlertKind[]>): Item[] {
  const s = (v: string | undefined) => v ?? "￿";
  const val = (i: Item): string | number => {
    switch (key) {
      case "ref": return i.ref;
      case "title": return i.title.toLowerCase();
      case "domain": return i.domain;
      case "type": return i.type;
      case "stage": return i.stage;
      case "status": return STATUSES.indexOf(i.status);
      case "priority": return priRank(i.priority);
      case "attention": return attRank(i.attention);
      case "owner": return ownerLabel(i).toLowerCase();
      case "accountable": return s(i.accountable?.toLowerCase());
      case "targetDate": return s(i.targetDate);
      case "product": return s(i.product?.toLowerCase());
      case "impact": return s(i.impactNature);
      case "alerts": return -(alerts.get(i.id)?.length ?? 0);
      case "updated": return i.updatedAt;
    }
  };
  return [...items].sort((a, b) => {
    const x = val(a), y = val(b);
    return (x < y ? -1 : x > y ? 1 : a.ref - b.ref) * dir;
  });
}

export { clientsLabel };
