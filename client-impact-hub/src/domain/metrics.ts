import { isOpen } from "./lifecycle";
import { ATTENTIONS, IMPACT_NATURES, PRIORITIES, type Attention, type ImpactNature, type Item, type Priority, type Review } from "./types";
import { joinList, plural } from "./util";

export const priRank = (p?: Priority): number => (p ? PRIORITIES.indexOf(p) : 3);
export const attRank = (a?: Attention): number => (a ? ATTENTIONS.indexOf(a) : 3);

export const byPriority = (a: Item, b: Item) => priRank(a.priority) - priRank(b.priority) || attRank(a.attention) - attRank(b.attention) || a.ref - b.ref;

export const inDomain = (items: Item[], domain: string | null) => (domain ? items.filter((i) => i.domain === domain) : items);

export const openItems = (items: Item[]) => items.filter(isOpen);

export function clientsLabel(item: Item): string {
  if (item.clientScope === "Named clients" && item.clients.length) return item.clients.join(", ");
  return item.segments.length ? `Multiple ${item.segments.join(", ")} clients` : "Multiple clients";
}

export function ownerLabel(item: Item): string {
  const others = item.involvedTeams.filter((t) => t !== item.leadTeam);
  return [item.leadTeam, ...others].filter(Boolean).join(" / ");
}

export interface Lane {
  attention: Attention | null;
  items: Item[];
}

/** Tile wall: one lane per attention level, items sorted by priority. */
export function lanes(items: Item[]): Lane[] {
  const open = openItems(items);
  const out: Lane[] = ATTENTIONS.map((attention) => ({ attention, items: open.filter((i) => i.attention === attention).sort(byPriority) }));
  const unset = open.filter((i) => !i.attention).sort(byPriority);
  if (unset.length) out.push({ attention: null, items: unset });
  return out.filter((l) => l.items.length);
}

export function heroSentence(items: Item[]): string {
  const open = openItems(items);
  if (!open.length) return "No open item.";
  const c = (a: Attention) => open.filter((i) => i.attention === a).length;
  const esc = c("Immediate escalation"), dec = c("Decision needed"), mon = c("Monitoring");
  const unset = open.length - esc - dec - mon;
  const parts: string[] = [];
  if (esc) parts.push(`${esc} ${esc === 1 ? "needs" : "need"} immediate escalation`);
  if (dec) parts.push(`${dec} ${dec === 1 ? "waits" : "wait"} for a management decision`);
  if (mon) parts.push(`${mon} ${mon === 1 ? "is" : "are"} under monitoring`);
  if (unset) parts.push(`${unset} still ${unset === 1 ? "has" : "have"} to be classified`);
  return joinList(parts) + ".";
}

export interface Kpis {
  open: number;
  critical: number;
  high: number;
  highEscalated: number;
  medium: number;
  noTarget: number;
  noTargetPct: number;
  escalations: number;
  decisions: number;
}

export function kpis(items: Item[]): Kpis {
  const open = openItems(items);
  const p = (x: Priority) => open.filter((i) => i.priority === x).length;
  const noTarget = open.filter((i) => !i.targetDate).length;
  return {
    open: open.length,
    critical: p("Critical"),
    high: p("High"),
    highEscalated: open.filter((i) => i.priority === "High" && i.attention === "Immediate escalation").length,
    medium: p("Medium"),
    noTarget,
    noTargetPct: Math.round((100 * noTarget) / Math.max(1, open.length)),
    escalations: open.filter((i) => i.attention === "Immediate escalation").length,
    decisions: open.filter((i) => i.attention === "Decision needed").length,
  };
}

/** Every open Critical and High item, never a manual list. */
export function topPriorities(items: Item[]): Item[] {
  return openItems(items)
    .filter((i) => i.priority === "Critical" || i.priority === "High")
    .sort(byPriority);
}

export function matrix(items: Item[]): number[][] {
  const open = openItems(items);
  return PRIORITIES.map((p) => ATTENTIONS.map((a) => open.filter((i) => i.priority === p && i.attention === a).length));
}

export function mismatchNote(items: Item[]): string {
  const open = openItems(items);
  const mis = open.filter((i) => i.priority === "High" && i.attention === "Immediate escalation");
  const notEsc = open.filter((i) => i.priority === "Critical" && i.attention !== "Immediate escalation");
  const parts: string[] = [];
  if (mis.length)
    parts.push(
      `${plural(mis.length, "high item")} ${mis.length === 1 ? "is" : "are"} already escalated (${mis.map((i) => i.shortTitle).join(", ")}). Consider raising ${mis.length === 1 ? "it" : "them"} to critical.`,
    );
  if (notEsc.length)
    parts.push(`${plural(notEsc.length, "critical item")} ${notEsc.length === 1 ? "is" : "are"} not escalated (${notEsc.map((i) => i.shortTitle).join(", ")}).`);
  const unset = open.filter((i) => !i.priority || !i.attention).length;
  if (unset) parts.push(`${plural(unset, "item")} not shown: priority or attention to classify.`);
  return parts.join(" ") || "Priority and attention are aligned.";
}

export function impactBreakdown(items: Item[]): { label: ImpactNature | "Not set"; count: number }[] {
  const open = openItems(items);
  const out: { label: ImpactNature | "Not set"; count: number }[] = IMPACT_NATURES.map((label) => ({ label, count: open.filter((i) => i.impactNature === label).length }));
  out.push({ label: "Not set", count: open.filter((i) => !i.impactNature).length });
  return out.filter((x) => x.count);
}

export interface TeamLoad {
  team: string;
  lead: number;
  involved: number;
}

export function teamLoad(items: Item[]): TeamLoad[] {
  const m = new Map<string, TeamLoad>();
  const get = (team: string) => {
    let t = m.get(team);
    if (!t) m.set(team, (t = { team, lead: 0, involved: 0 }));
    return t;
  };
  for (const i of openItems(items)) {
    for (const t of new Set([i.leadTeam, ...i.involvedTeams])) if (t) get(t).involved++;
    if (i.leadTeam) get(i.leadTeam).lead++;
  }
  return [...m.values()].sort((a, b) => b.lead - a.lead || b.involved - a.involved || a.team.localeCompare(b.team));
}

/** Key message of the "Where items sit" slide, e.g. "10 of 14 items involve IT, and IT leads 6 of them." */
export function teamKeyMessage(items: Item[]): { n: number; total: number; text: string } | null {
  const total = openItems(items).length;
  const load = teamLoad(items);
  if (!load.length) return null;
  const top = [...load].sort((a, b) => b.involved - a.involved || b.lead - a.lead)[0];
  const second = load.find((t) => t.team !== top.team && t.lead > 0);
  let text = `${total === 1 ? "item involves" : "items involve"} ${top.team}, and ${top.team} leads ${top.lead} of them.`;
  if (second) text += ` ${second.team} leads ${second.lead}.`;
  return { n: top.involved, total, text };
}

export function productPressure(items: Item[]): { top: { product: string; items: Item[] }[]; rest: { product: string; items: Item[] }[]; unset: number } {
  const m = new Map<string, Item[]>();
  let unset = 0;
  for (const i of openItems(items)) {
    if (!i.product) {
      unset++;
      continue;
    }
    const l = m.get(i.product);
    if (l) l.push(i);
    else m.set(i.product, [i]);
  }
  const all = [...m.entries()].map(([product, its]) => ({ product, items: its.sort(byPriority) })).sort((a, b) => b.items.length - a.items.length || a.product.localeCompare(b.product));
  return { top: all.filter((p) => p.items.length > 1), rest: all.filter((p) => p.items.length === 1), unset };
}

// ---------------------------------------------------------------- review comparison

export interface Comparison {
  added: Item[];
  closed: Item[];
  worsened: Item[];
  improved: Item[];
  unchanged: Item[];
  removed: Item[];
}

/** Compares two portfolios (previous snapshot, current snapshot or live data). */
export function compare(prev: Item[], curr: Item[]): Comparison {
  const before = new Map(prev.map((i) => [i.id, i]));
  const c: Comparison = { added: [], closed: [], worsened: [], improved: [], unchanged: [], removed: [] };
  for (const now of curr) {
    const was = before.get(now.id);
    before.delete(now.id);
    if (!isOpen(now)) {
      if (!was || isOpen(was)) c.closed.push(now);
      continue;
    }
    if (!was || !isOpen(was)) {
      c.added.push(now);
      continue;
    }
    const dp = priRank(now.priority) - priRank(was.priority);
    const da = attRank(now.attention) - attRank(was.attention);
    if (dp < 0 || da < 0) c.worsened.push(now);
    else if (dp > 0 || da > 0) c.improved.push(now);
    else c.unchanged.push(now);
  }
  c.removed = [...before.values()].filter(isOpen);
  for (const k of Object.keys(c) as (keyof Comparison)[]) c[k].sort(byPriority);
  return c;
}

export const sortReviews = (reviews: Review[]) => [...reviews].sort((a, b) => a.asOf.localeCompare(b.asOf) || a.createdAt.localeCompare(b.createdAt));

export type MetricKey = "open" | "critical" | "high" | "medium" | "noTarget" | "closed" | "escalations" | "decisions";

export interface Trend {
  /** Review preceding the current view, if any. */
  previous: Review | null;
  /** One point per review (oldest first), the last one being the current view. At most 6. */
  series: Record<MetricKey, number[]>;
  /** One label per point of the series: review dates, then "Live" for live data. */
  labels: string[];
  delta: Record<MetricKey, number> | null;
  comparison: Comparison | null;
}

/**
 * Builds the history used by indicator deltas and sparklines.
 * `viewed` is the review being looked at, or null for live data.
 */
export function trend(reviews: Review[], liveItems: Item[], viewed: Review | null, domain: string | null): Trend {
  const sorted = sortReviews(reviews);
  const chain: Item[][] = [];
  const allLabels: string[] = [];
  let previous: Review | null = null;
  if (viewed) {
    const idx = sorted.findIndex((r) => r.id === viewed.id);
    const upTo = sorted.slice(0, idx + 1);
    previous = idx > 0 ? sorted[idx - 1] : null;
    for (const r of upTo) {
      chain.push(inDomain(r.snapshot, domain));
      allLabels.push(r.asOf);
    }
  } else {
    previous = sorted[sorted.length - 1] ?? null;
    for (const r of sorted) {
      chain.push(inDomain(r.snapshot, domain));
      allLabels.push(r.asOf);
    }
    chain.push(inDomain(liveItems, domain));
    allLabels.push("Live");
  }
  const labels = allLabels.slice(-6);
  const points = chain.map((items, i) => {
    const k = kpis(items);
    return { ...k, closed: i === 0 ? 0 : compare(chain[i - 1], items).closed.length };
  });
  const keys: MetricKey[] = ["open", "critical", "high", "medium", "noTarget", "closed", "escalations", "decisions"];
  const last6 = points.slice(-6);
  const series = Object.fromEntries(keys.map((k) => [k, last6.map((p) => p[k])])) as Record<MetricKey, number[]>;
  if (points.length < 2) return { previous: null, series, labels, delta: null, comparison: null };
  const a = points[points.length - 2], b = points[points.length - 1];
  const delta = Object.fromEntries(keys.map((k) => [k, b[k] - a[k]])) as Record<MetricKey, number>;
  return { previous, series, labels, delta, comparison: compare(chain[chain.length - 2], chain[chain.length - 1]) };
}

/** Starting point for the editorial "Management actions required" slide. Always editable. */
export function suggestManagementActions(items: Item[]): string[] {
  const open = openItems(items);
  const k = kpis(items);
  const out: string[] = [];
  const noOwner = open.filter((i) => !i.accountable).length;
  if (k.noTarget || noOwner) out.push(`Confirm accountable owners and target dates for ${k.noTarget === open.length ? "all open items" : "the open items still missing them"}.`);
  const crit = open.filter((i) => i.priority === "Critical");
  if (crit.length) out.push(`Escalate the critical ${joinList(crit.slice(0, 3).map((i) => i.shortTitle))} ${crit.length === 1 ? "issue" : "issues"} until resolution is confirmed.`);
  if (k.decisions) out.push(`Take the ${plural(k.decisions, "decision")} requested on the open items waiting for management.`);
  out.push("Review progress at each committee until the open-item backlog is materially reduced.");
  return out;
}
