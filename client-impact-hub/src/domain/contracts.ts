// Client contracts: four validation steps, then a contract status.
import type { Repository } from "../data/repository";
import { CONTRACT_STATUS, CONTRACT_STEPS, type Contract, type ContractStep, type ContractStepKey, type StepState } from "./types";
import { addDays, cleanText, isoDay, normKey, nowIso, uid } from "./util";

export const emptySteps = (): Record<ContractStepKey, ContractStep> => ({
  prospection: { state: "Pending" },
  risk: { state: "Pending" },
  compliance: { state: "Pending" },
  legal: { state: "Pending" },
});

export const stepList = (c: Contract) => CONTRACT_STEPS.map((s) => ({ ...s, step: c.steps[s.key] }));

export const clearedCount = (c: Contract) => stepList(c).filter((s) => s.step.state === "Cleared").length;
export const isFullyCleared = (c: Contract) => clearedCount(c) === CONTRACT_STEPS.length;
export const isBlocked = (c: Contract) => stepList(c).some((s) => s.step.state === "Rejected");

/** First step that is not cleared: where the contract currently sits. */
export function currentStep(c: Contract): { key: ContractStepKey; label: string; step: ContractStep } | null {
  return stepList(c).find((s) => s.step.state !== "Cleared") ?? null;
}

export type StatusKind = "validated" | "closed" | "progress";

/** Groups any status wording into validated, closed or still in progress. */
export function statusKind(status: string): StatusKind {
  const k = normKey(status);
  if (/valid|sign/.test(k)) return "validated";
  if (/clotur|closed|clos\b|rejet|reject|abandon|annul|cancel/.test(k)) return "closed";
  return "progress";
}

export interface ParsedStatus {
  status: string;
  routing?: string;
  /** True when the wording was mapped to one of the hub's statuses. */
  mapped: boolean;
}

/**
 * Reads the STATUS cell. A final status is mapped to the hub's wording; a hand-off chain
 * ("LEGAL→AML→FISCALITE", "RM X →CLIENT") means the contract is in progress and is kept as its routing.
 */
export function parseStatusCell(value: unknown): ParsedStatus {
  const raw = cleanText(value).replace(/\n/g, " ");
  if (!raw) return { status: CONTRACT_STATUS.progress, mapped: true };
  if (/→|->|=>|➔|➜|⇒/.test(raw)) {
    const routing = raw.split(/\s*(?:→|->|=>|➔|➜|⇒)\s*/).map((s) => s.trim()).filter(Boolean).join(" → ");
    return { status: CONTRACT_STATUS.progress, routing, mapped: true };
  }
  const k = normKey(raw);
  if (/^(contrat )?(valide|validee?|signe|signee?)$|^contract validated$|^validated$|^signed$/.test(k)) return { status: CONTRACT_STATUS.validated, mapped: true };
  if (/^(relation )?(cloturee?|close|closee?)$|^relationship closed$|^closed$/.test(k)) return { status: CONTRACT_STATUS.closed, mapped: true };
  if (/^(en cours|in progress|encours)$/.test(k)) return { status: CONTRACT_STATUS.progress, mapped: true };
  return { status: raw, mapped: false };
}

export function whereLabel(c: Contract): string {
  const kind = statusKind(c.status);
  if (kind === "progress" && c.routing) return `With ${c.routing}`;
  if (kind === "closed") return "Relationship closed";
  const cur = currentStep(c);
  if (!cur) return "All steps cleared";
  if (kind === "validated") return `Validated, ${clearedCount(c)} of ${CONTRACT_STEPS.length} steps recorded`;
  if (cur.step.state === "Rejected") return `Rejected at ${cur.label.toLowerCase()}`;
  return `${cur.step.state === "In progress" ? "In progress" : "Waiting"}: ${cur.label.toLowerCase()}`;
}

export interface ContractStats {
  total: number;
  validated: number;
  closed: number;
  progress: number;
  cleared: number;
  blocked: number;
  inFlight: number;
  /** Per step: how many contracts are in each state. */
  byStep: { key: ContractStepKey; label: string; counts: Record<StepState, number> }[];
  byProvince: { province: string; total: number; validated: number }[];
  byStatus: { status: string; count: number }[];
}

export function contractStats(contracts: Contract[]): ContractStats {
  const byStep = CONTRACT_STEPS.map((s) => {
    const counts: Record<StepState, number> = { Pending: 0, "In progress": 0, Cleared: 0, Rejected: 0 };
    for (const c of contracts) counts[c.steps[s.key].state]++;
    return { key: s.key, label: s.label, counts };
  });
  const prov = new Map<string, { province: string; total: number; validated: number }>();
  const stat = new Map<string, number>();
  for (const c of contracts) {
    const p = c.province || "Not set";
    const e = prov.get(p) ?? { province: p, total: 0, validated: 0 };
    e.total++;
    if (statusKind(c.status) === "validated") e.validated++;
    prov.set(p, e);
    const st = c.status || "Not set";
    stat.set(st, (stat.get(st) ?? 0) + 1);
  }
  const cleared = contracts.filter(isFullyCleared).length;
  const blocked = contracts.filter(isBlocked).length;
  const kinds = contracts.map((c) => statusKind(c.status));
  return {
    total: contracts.length,
    validated: kinds.filter((k) => k === "validated").length,
    closed: kinds.filter((k) => k === "closed").length,
    progress: kinds.filter((k) => k === "progress").length,
    cleared,
    blocked,
    inFlight: contracts.length - cleared - blocked,
    byStep,
    byProvince: [...prov.values()].sort((a, b) => b.total - a.total || a.province.localeCompare(b.province)),
    byStatus: [...stat.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count || a.status.localeCompare(b.status)),
  };
}

export function normalizeContract(c: Contract): Contract {
  const steps = emptySteps();
  for (const { key } of CONTRACT_STEPS) {
    const s = c.steps?.[key] ?? { state: "Pending" as StepState };
    steps[key] = { state: s.state };
    if (s.date) steps[key].date = s.date;
    if (s.note && cleanText(s.note)) steps[key].note = cleanText(s.note);
  }
  const out: Contract = { ...c, province: cleanText(c.province), client: cleanText(c.client), status: cleanText(c.status), steps };
  if (out.notes && cleanText(out.notes)) out.notes = cleanText(out.notes);
  else delete out.notes;
  if (out.routing && cleanText(out.routing) && statusKind(out.status) === "progress") out.routing = cleanText(out.routing).replace(/\n/g, " ");
  else delete out.routing;
  return out;
}

export const nextContractRef = (contracts: Pick<Contract, "ref">[]) => contracts.reduce((m, c) => Math.max(m, c.ref), 0) + 1;

export async function saveContract(repo: Repository, draft: Omit<Contract, "id" | "ref" | "createdAt" | "updatedAt"> & { id?: string }): Promise<Contract> {
  const { contracts } = await repo.loadAll();
  const existing = draft.id ? contracts.find((c) => c.id === draft.id) : undefined;
  const now = nowIso();
  const contract = normalizeContract({
    ...draft,
    id: existing?.id ?? uid(),
    ref: existing?.ref ?? nextContractRef(contracts),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });
  if (!contract.client) throw new Error("Choose the client of the contract.");
  await repo.putContracts([contract]);
  return contract;
}

// ---------------------------------------------------------------- reading a step cell from Excel

const REJECTED = ["defavorable", "negatif", "rejete", "refuse", "non conforme", "ko", "unfavourable", "unfavorable", "rejected", "non favorable"];
const IN_PROGRESS = ["en cours", "encours", "in progress", "en attente", "attente", "ongoing", "en traitement", "planifie", "prevue", "prevu"];
const CLEARED = ["favorable", "ok", "oui", "yes", "fait", "faite", "done", "valide", "validee", "conforme", "positif", "effectue", "effectuee", "realise", "realisee", "x", "cleared", "favourable"];
const PENDING = ["", "-", "n/a", "na", "non", "no", "pas encore", "a faire", "pending", "tbd", "neant"];

export interface ParsedStep {
  step: ContractStep;
  /** False when the text was not recognised: the cell is kept as a note and the step set to "In progress" for checking. */
  recognised: boolean;
}

/** Reads one step cell: a date means done on that date, keywords give the state, anything else is kept as a note. */
export function parseStepCell(value: unknown, parseDate: (v: unknown) => string | undefined): ParsedStep {
  if (value instanceof Date || typeof value === "number") {
    const date = parseDate(value);
    return date ? { step: { state: "Cleared", date }, recognised: true } : { step: { state: "Pending" }, recognised: true };
  }
  const raw = cleanText(value);
  const k = normKey(raw).replace(/[.!]+$/, "");
  if (PENDING.includes(k)) return { step: { state: "Pending" }, recognised: true };
  const asDate = /\d{1,4}[/.\-]\d{1,2}[/.\-]\d{1,4}/.test(raw) ? parseDate(raw.match(/\d{1,4}[/.\-]\d{1,2}[/.\-]\d{1,4}/)![0]) : undefined;
  const has = (list: string[]) => list.some((w) => k === w || new RegExp(`(^|[^a-z])${w.replace(/ /g, "\\s+")}([^a-z]|$)`).test(k));
  const exact = (list: string[]) => list.includes(k);
  let state: StepState | null = null;
  // Order matters: "défavorable" and "non conforme" contain the cleared keywords.
  if (has(REJECTED)) state = "Rejected";
  else if (has(IN_PROGRESS)) state = "In progress";
  else if (has(CLEARED)) state = "Cleared";
  else if (asDate && k.replace(/[\d/.\-\s]/g, "") === "") state = "Cleared";
  const step: ContractStep = { state: state ?? "In progress" };
  if (asDate) step.date = asDate;
  // Keep the wording whenever it says more than the bare keyword.
  if (!(exact(REJECTED) || exact(IN_PROGRESS) || exact(CLEARED)) && !(asDate && k.replace(/[\d/.\-\s]/g, "") === "")) step.note = raw;
  return { step, recognised: state !== null };
}

// ---------------------------------------------------------------- demo

const V = CONTRACT_STATUS.validated, P = CONTRACT_STATUS.progress, X = CONTRACT_STATUS.closed;
const OK4: StepState[] = ["Cleared", "Cleared", "Cleared", "Cleared"];
const DEMO: [string, string, StepState[], string, (number | null)[], string?][] = [
  ["Kinshasa", "Aurelis Télécom", OK4, V, [-80, -66, -51, -40]],
  ["Kinshasa", "Brasseries Kimya", ["Cleared", "Cleared", "Cleared", "In progress"], P, [-45, -33, -20, null], "Legal → AML → Tax"],
  ["Kinshasa", "Transports Mbila", ["Cleared", "Cleared", "In progress", "Pending"], P, [-30, -18, null, null], "Compliance → Legal"],
  ["Kinshasa", "Station Limete Nord", ["Cleared", "Cleared", "Pending", "Pending"], X, [-90, -75, null, null]],
  ["Lubumbashi", "Minéra Katala", OK4, V, [-120, -100, -84, -70]],
  ["Lubumbashi", "Fonderies du Sud", ["Cleared", "Rejected", "Pending", "Pending"], X, [-60, -41, null, null]],
  ["Lubumbashi", "Cimenterie Lukala", ["Cleared", "In progress", "Pending", "Pending"], P, [-14, null, null, null], "RM A. Mbala → Risk"],
  ["Kolwezi", "Cuivres de Kolwa", ["Cleared", "Cleared", "Pending", "Pending"], P, [-70, -52, null, null], "RM A. Mbala → Client"],
  ["Kolwezi", "Logistique Dilolo", ["Cleared", "Pending", "Pending", "Pending"], P, [-9, null, null, null], "RM C. Ilunga → Legal"],
  ["Goma", "Coopérative Virunga Café", ["Cleared", "Cleared", "Cleared", "Pending"], P, [-50, -36, -22, null], "Legal → AML → Tax"],
  ["Goma", "Agro-Savane SA", OK4, V, [-95, -80, -66, -52]],
  ["Matadi", "Port Sec de Matadi", ["Cleared", "Cleared", "Pending", "Pending"], V, [-28, -15, null, null]],
  ["Matadi", "Sucrière du Bas-Fleuve", ["Cleared", "Pending", "Pending", "Pending"], X, [-110, null, null, null]],
  ["Kisangani", "Scieries de la Lindi", ["Cleared", "In progress", "Pending", "Pending"], P, [-21, null, null, null], "RM C. Ilunga → Client"],
];

const DEMO_NOTES: Partial<Record<StepState, string[]>> = {
  Rejected: ["Structure de l'actionnariat non documentée.", "Pièces KYC incomplètes, avis défavorable en l'état."],
  "In progress": ["Dossier transmis, retour attendu sous dix jours.", "Visite planifiée avec le Relationship Manager."],
};

export function demoContracts(today = isoDay()): Contract[] {
  let n = 0;
  return DEMO.map(([province, client, states, status, days, routing], i) => {
    const steps = emptySteps();
    CONTRACT_STEPS.forEach(({ key }, k) => {
      steps[key] = { state: states[k] };
      if (days[k] !== null) steps[key].date = addDays(today, days[k]!);
      const notes = DEMO_NOTES[states[k]];
      if (notes) steps[key].note = notes[n++ % notes.length];
    });
    const at = `${addDays(today, Math.min(...days.filter((d): d is number => d !== null), -3))}T09:00:00.000Z`;
    return normalizeContract({ id: uid(), ref: i + 1, province, client, steps, status, routing, createdAt: at, updatedAt: at });
  });
}
