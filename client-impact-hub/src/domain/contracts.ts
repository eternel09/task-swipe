// Client contracts: four validation steps, then a contract status.
import type { Repository } from "../data/repository";
import { CONTRACT_STEPS, type Contract, type ContractStep, type ContractStepKey, type ContractView, type Customer, type StepState } from "./types";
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

export function whereLabel(c: Contract): string {
  const cur = currentStep(c);
  if (!cur) return "All steps cleared";
  if (cur.step.state === "Rejected") return `Rejected at ${cur.label.toLowerCase()}`;
  return `${cur.step.state === "In progress" ? "In progress" : "Waiting"}: ${cur.label.toLowerCase()}`;
}

export interface ContractStats {
  total: number;
  cleared: number;
  blocked: number;
  inFlight: number;
  /** Per step: how many contracts are in each state. */
  byStep: { key: ContractStepKey; label: string; counts: Record<StepState, number> }[];
  byProvince: { province: string; total: number; cleared: number }[];
  byStatus: { status: string; count: number }[];
}

/** Statistics need the customer's province, so they work on resolved contracts (see resolveContracts). */
export function contractStats(contracts: ContractView[]): ContractStats {
  const byStep = CONTRACT_STEPS.map((s) => {
    const counts: Record<StepState, number> = { Pending: 0, "In progress": 0, Cleared: 0, Rejected: 0 };
    for (const c of contracts) counts[c.steps[s.key].state]++;
    return { key: s.key, label: s.label, counts };
  });
  const prov = new Map<string, { province: string; total: number; cleared: number }>();
  const stat = new Map<string, number>();
  for (const c of contracts) {
    const p = c.province || "Not set";
    const e = prov.get(p) ?? { province: p, total: 0, cleared: 0 };
    e.total++;
    if (isFullyCleared(c)) e.cleared++;
    prov.set(p, e);
    const st = c.status || "Not set";
    stat.set(st, (stat.get(st) ?? 0) + 1);
  }
  const cleared = contracts.filter(isFullyCleared).length;
  const blocked = contracts.filter(isBlocked).length;
  return {
    total: contracts.length,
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
  const out: Contract = { id: c.id, ref: c.ref, customerId: c.customerId, steps, status: cleanText(c.status), notes: c.notes, createdAt: c.createdAt, updatedAt: c.updatedAt };
  if (out.notes && cleanText(out.notes)) out.notes = cleanText(out.notes);
  else delete out.notes;
  return out;
}

export const nextContractRef = (contracts: Pick<Contract, "ref">[]) => contracts.reduce((m, c) => Math.max(m, c.ref), 0) + 1;

export async function saveContract(repo: Repository, draft: Omit<Contract, "id" | "ref" | "createdAt" | "updatedAt"> & { id?: string }): Promise<Contract> {
  const { contracts, customers } = await repo.loadAll();
  const existing = draft.id ? contracts.find((c) => c.id === draft.id) : undefined;
  if (!customers.some((k) => k.id === draft.customerId)) throw new Error("Choose the customer of the contract. Customers are created in Customers.");
  const now = nowIso();
  const contract = normalizeContract({
    ...draft,
    id: existing?.id ?? uid(),
    ref: existing?.ref ?? nextContractRef(contracts),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });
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

const DEMO: [string, string, StepState[], string, (number | null)[]][] = [
  ["Kinshasa", "Aurelis Télécom", ["Cleared", "Cleared", "Cleared", "Cleared"], "Signed", [-80, -66, -51, -40]],
  ["Kinshasa", "Brasseries Kimya", ["Cleared", "Cleared", "Cleared", "In progress"], "In progress", [-45, -33, -20, null]],
  ["Kinshasa", "Transports Mbila", ["Cleared", "Cleared", "In progress", "Pending"], "In progress", [-30, -18, null, null]],
  ["Haut-Katanga", "Minéra Katala", ["Cleared", "Cleared", "Cleared", "Cleared"], "Signed", [-120, -100, -84, -70]],
  ["Haut-Katanga", "Fonderies du Sud", ["Cleared", "Rejected", "Pending", "Pending"], "Rejected", [-60, -41, null, null]],
  ["Haut-Katanga", "Cimenterie Lukala", ["Cleared", "In progress", "Pending", "Pending"], "In progress", [-14, null, null, null]],
  ["Lualaba", "Cuivres de Kolwa", ["Cleared", "Cleared", "Rejected", "Pending"], "On hold", [-70, -52, -37, null]],
  ["Lualaba", "Logistique Dilolo", ["In progress", "Pending", "Pending", "Pending"], "In progress", [null, null, null, null]],
  ["Nord-Kivu", "Coopérative Virunga Café", ["Cleared", "Cleared", "Cleared", "Pending"], "In progress", [-50, -36, -22, null]],
  ["Nord-Kivu", "Agro-Savane SA", ["Cleared", "Cleared", "Cleared", "Cleared"], "Signed", [-95, -80, -66, -52]],
  ["Kongo Central", "Port Sec de Matadi", ["Cleared", "Cleared", "In progress", "Pending"], "In progress", [-28, -15, null, null]],
  ["Kongo Central", "Sucrière du Bas-Fleuve", ["Pending", "Pending", "Pending", "Pending"], "In progress", [null, null, null, null]],
  ["Tshopo", "Scieries de la Lindi", ["Cleared", "In progress", "Pending", "Pending"], "In progress", [-21, null, null, null]],
  ["Kasaï-Oriental", "Diamants Mbuji", ["Cleared", "Cleared", "Cleared", "In progress"], "In progress", [-64, -47, -30, null]],
];

const DEMO_NOTES: Partial<Record<StepState, string[]>> = {
  Rejected: ["Structure de l'actionnariat non documentée.", "Pièces KYC incomplètes, avis défavorable en l'état."],
  "In progress": ["Dossier transmis, retour attendu sous dix jours.", "Visite planifiée avec le Relationship Manager."],
};

const DEMO_RM = ["Samuel Nkosi", "Clarisse Mbuyi", "Odile Tshimanga"];

/** Demo customers (the records) and their contracts (which only point to them). */
export function demoOnboarding(today = isoDay()): { customers: Customer[]; contracts: Contract[] } {
  let n = 0;
  const customers: Customer[] = [];
  const contracts = DEMO.map(([province, client, states, status, days], i) => {
    const steps = emptySteps();
    CONTRACT_STEPS.forEach(({ key }, k) => {
      steps[key] = { state: states[k] };
      if (days[k] !== null) steps[key].date = addDays(today, days[k]!);
      const notes = DEMO_NOTES[states[k]];
      if (notes) steps[key].note = notes[n++ % notes.length];
    });
    const at = `${addDays(today, Math.min(...days.filter((d): d is number => d !== null), -3))}T09:00:00.000Z`;
    const customer: Customer = { id: uid(), name: client, province, segment: i % 3 === 0 ? "Corporate" : i % 3 === 1 ? "SME" : "PSI", relationshipManager: DEMO_RM[i % DEMO_RM.length], createdAt: at, updatedAt: at };
    customers.push(customer);
    return { id: uid(), ref: i + 1, customerId: customer.id, steps, status, createdAt: at, updatedAt: at };
  });
  // Two customers whose onboarding has not started: a record, no contract yet.
  const at = `${addDays(today, -2)}T09:00:00.000Z`;
  customers.push({ id: uid(), name: "Transit Kasumbalesa", province: "Haut-Katanga", segment: "SME", relationshipManager: DEMO_RM[0], createdAt: at, updatedAt: at });
  customers.push({ id: uid(), name: "Pharma Bandal", province: "Kinshasa", segment: "Corporate", relationshipManager: DEMO_RM[1], createdAt: at, updatedAt: at });
  return { customers, contracts };
}
