// Fictional demo portfolio. Every client and person name is invented.
import { deriveStatus } from "./lifecycle";
import type { Action, Attention, DataSet, ImpactNature, Item, ItemType, JournalEntry, Priority, RefLists, Review } from "./types";
import { DEFAULT_SETTINGS, DRC_PROVINCES } from "./types";
import { demoContracts } from "./contracts";
import { addDays, isoDay, uid } from "./util";

interface Seed {
  ref: number;
  domain?: string;
  title: string;
  short: string;
  type: ItemType;
  stage: string;
  pri: Priority;
  att: Attention;
  product: string;
  impact: ImpactNature;
  clients?: string[];
  segments?: string[];
  region?: string;
  teams: string[];
  accountable?: string;
  /** Target date, in days from today. */
  target?: number;
  opened: number;
  cr?: string[];
  request: string;
  summary: string;
  ask?: string;
  hold?: string;
  notes: [number, JournalEntry["kind"], string][];
  actions?: [string, string, number | null, boolean?][];
}

const SEEDS: Seed[] = [
  { ref: 1, title: "SWIFT payments posted on the e-banking portal but not executed", short: "SWIFT payments not executed", type: "Problem", stage: "Root-cause analysis", pri: "Critical", att: "Immediate escalation", product: "SWIFT payments", impact: "Productivity", region: "ALL", teams: ["IT", "Operations"], accountable: "Hervé Malonda", target: 6, opened: -41, request: "Restaurer la disponibilité des virements SWIFT locaux et internationaux initiés depuis le portail e-banking.", summary: "Complete the root-cause analysis and confirm service stability before the next payment run.", notes: [[-12, "IT comment", "Incident reproduit en pré-production : les opérations sont postées mais restent bloquées dans la file d'attente du connecteur SWIFT."], [-3, "Action note", "Le cas reste en observation. Un correctif du connecteur est en test, résultat attendu en fin de semaine."]], actions: [["Share the root-cause report with Operations", "Hervé Malonda", -1], ["Confirm two clean payment runs after the fix", "Operations", 5]] },
  { ref: 2, title: "Retail accounts migration to the new core banking platform", short: "Retail accounts migration", type: "Project", stage: "In progress", pri: "High", att: "Decision needed", product: "Core banking", impact: "Productivity", region: "ALL", teams: ["IT", "Business"], accountable: "Clarisse Mbuyi", opened: -70, request: "Bascule des comptes retail vers la nouvelle plateforme, avec un plan de communication aux clients concernés.", summary: "Share the project plan and decide the cut-over weekend.", ask: "Approve the cut-over weekend proposed by IT and the client communication plan.", notes: [[-9, "IT comment", "CR done and all support provided. Waiting for the business sign-off on the cut-over date."]], actions: [["Send the project plan to the requesting client", "Clarisse Mbuyi", 3]] },
  { ref: 3, title: "Payment certificates: extremely slow issuance for the consular fees project", short: "Consular fees certificates", type: "Project", stage: "In progress", pri: "Critical", att: "Immediate escalation", product: "Payment certificates", impact: "Reputational risk", segments: ["PSI"], region: "HO", teams: ["IT", "Business"], target: -4, opened: -55, request: "Lenteur extrême pour l'émission des attestations de paiement (paiements manuels et électroniques).\n1. Portail d'accès aux informations du projet\n2. Connexion host-to-host et API avec le ministère", summary: "Allocate a dedicated resource and restore the client's access to the e-banking portal.", notes: [[-20, "IT comment", "Une extraction complète de l'activité a été remise au client sur support sécurisé."], [-6, "Action note", "Un nouveau problème est survenu sur l'accès au portail. Une ressource dédiée doit être allouée au client."]], actions: [["Name a dedicated IT resource for the client", "IT", -2]] },
  { ref: 4, title: "End-of-day pending operations report for relationship managers", short: "End-of-day pending operations", type: "Enhancement", stage: "CR drafting", pri: "High", att: "Decision needed", product: "Reporting", impact: "Service quality", region: "HO", teams: ["Business", "IT"], accountable: "Louise Kanza", opened: -33, request: "Automatiser le processus et envoyer un rapport automatisé aux Relationship Managers dans la journée.", summary: "Finalize and submit the CR with IT support.", ask: "Confirm the CR is prioritized in the next IT release.", notes: [[-8, "IT comment", "Please share the CR."], [-8, "Action note", "Rédaction du CR par le Business, avec l'assistance de l'IT."]], actions: [["Draft the CR with IT support", "Louise Kanza", 8]] },
  { ref: 5, title: "Automatic tax payment certificates for corporate clients", short: "Tax payment certificates", type: "Enhancement", stage: "Need expressed", pri: "High", att: "Decision needed", product: "Payment certificates", impact: "Service quality", segments: ["Corporate", "PSI", "SME"], region: "HO", teams: ["Business", "IT"], opened: -29, request: "Émettre automatiquement les attestations de paiement de taxes aux clients Corporate, PSI et SME.", summary: "Clarify the need and hold the stakeholder review of the client experience.", notes: [[-16, "IT comment", "Expliciter le problème afin d'orienter le contenu du CR à rédiger."]] },
  { ref: 6, title: "Time deposits: auto-renewal and auto-closure control", short: "TD renewal and closure control", type: "Problem", stage: "Regression testing", pri: "Medium", att: "Monitoring", product: "Time deposits", impact: "Productivity", region: "ALL", teams: ["Operations", "Business"], accountable: "Patrick Ilunga", target: 12, opened: -90, cr: ["GDA30112"], request: "CR GDA30112 approved and implemented to enforce coherence between auto-renewal and auto-closure. Regression test needed to confirm the fix.", summary: "Complete regression testing and confirm the fix is effective.", notes: [[-5, "Action note", "Ops et Business : tests de non-régression en cours, 60 % des cas passés."]], actions: [["Run the remaining regression cases", "Patrick Ilunga", 4], ["Confirm test results to Risk", "Operations", 10]] },
  { ref: 7, title: "Time deposits: inaccurate interest computation", short: "TD interest computation", type: "Problem", stage: "Fix in progress", pri: "High", att: "Immediate escalation", product: "Time deposits", impact: "Client impact", region: "ALL", teams: ["IT", "Risk"], accountable: "Hervé Malonda", target: 9, opened: -62, cr: ["GDA30247"], request: "CR GDA30247 approved to fix inaccurate interest computation caused by the day-count convention. Implementation in progress.", summary: "Complete development and the Risk review in the test environment.", notes: [[-4, "IT comment", "Development on going. Risk required IT to review the solution deployed in Test."]], actions: [["Review the fix deployed in Test", "Risk", 2]] },
  { ref: 8, title: "Time deposits: maturity monitoring dashboard for relationship managers", short: "TD monitoring dashboard", type: "Project", stage: "Scoping", pri: "Medium", att: "Monitoring", product: "Time deposits", impact: "Productivity", region: "ALL", teams: ["Data"], opened: -48, request: "Dashboard de suivi des dépôts à terme avec escalade et relances, accessible aux Relationship Managers.", summary: "Provide an assessment and a target delivery date for the dashboard.", notes: [[-22, "IT comment", "Data team to revert with an estimate."]] },
  { ref: 9, title: "Electronic receipts for cash collection", short: "Electronic receipts", type: "Enhancement", stage: "Go-live", pri: "High", att: "Decision needed", product: "E-receipts", impact: "Client impact", clients: ["Brasseries Kimya"], region: "ALL", teams: ["Business", "Operations"], accountable: "Patrick Ilunga", target: 15, opened: -120, request: "CR raised, approved by Risk, UAT done. Production phase to finalize; the client confirmed the need is still current.", summary: "Complete the go-live and obtain the client's written confirmation.", ask: "Approve the go-live date once the client's written confirmation is received.", notes: [[-7, "Action note", "Confirmation obtenue que les reçus électroniques sont émis par la banque. Le client doit revenir avec une confirmation écrite."]], actions: [["Obtain the client's written confirmation", "Louise Kanza", 6]] },
  { ref: 10, title: "Daily reports on incoming and outgoing flows", short: "Daily flow reports", type: "Enhancement", stage: "Development", pri: "Medium", att: "Monitoring", product: "Reporting", impact: "Productivity", region: "ALL", teams: ["Data", "IT"], target: 30, opened: -44, request: "BRD filled out and submitted. A target implementation date is needed.", summary: "Confirm the implementation date and maintain the interim workaround.", notes: [[-10, "Action note", "Un workaround intérimaire a été trouvé à partir du rapport du dashboard."]] },
  { ref: 11, title: "Cash withdrawal vouchers fail in core banking after several agent operations", short: "Withdrawal vouchers failing", type: "Problem", stage: "Identified", pri: "High", att: "Decision needed", product: "Core banking", impact: "Productivity", region: "ALL", teams: ["IT", "RM"], opened: -18, request: "Corriger la défaillance du core banking ou proposer l'émission depuis le portail e-banking.", summary: "Obtain the client contact and investigate the failure.", notes: [[-18, "IT comment", "Le RM doit transmettre le contact du client qui se plaint."]], actions: [["Send the client contact to IT", "Samuel Nkosi", -6]] },
  { ref: 12, title: "MT940 statements not delivered every morning", short: "MT940 availability", type: "Client case", stage: "Under analysis", pri: "High", att: "Immediate escalation", product: "MT940 statements", impact: "Client impact", clients: ["Aurelis Télécom"], region: "ALL", teams: ["IT"], accountable: "Mechack Lutumba", target: 3, opened: -15, request: "Corriger les paramétrages liés à l'envoi quotidien des relevés MT940.", summary: "Correct the MT940 configuration and confirm resolution with the client.", notes: [[-2, "IT comment", "Analyse en cours : le paramétrage du canal d'envoi a été modifié lors de la dernière mise en production."]], actions: [["Fix the delivery channel configuration", "Mechack Lutumba", 2]] },
  { ref: 13, title: "Certified bank statements downloadable from the e-banking portal", short: "Certified statements on portal", type: "Enhancement", stage: "Need expressed", pri: "High", att: "Decision needed", product: "E-banking portal", impact: "Client impact", segments: ["PSI"], region: "ALL", teams: ["Business", "IT"], opened: -26, request: "Les clients ne devraient plus devoir se présenter en agence pour obtenir un relevé certifié.", summary: "Raise the CR and enable certified statements through the portal.", ask: "Decide whether certified statements may carry a digital seal instead of a wet stamp.", notes: [[-11, "IT comment", "CR nécessaire pour ce cas."]] },
  { ref: 14, domain: "Commerce International", title: "Import licence validation blocked on the single-window platform", short: "Import licence validation", type: "Client case", stage: "Waiting on client", pri: "Medium", att: "Monitoring", product: "Trade finance", impact: "Client impact", clients: ["Minéra Katala"], teams: ["Commerce International"], accountable: "Odile Tshimanga", target: 20, opened: -37, request: "Validation du traitement des opérations relevant des licences d'importation de biens et de services.", summary: "Client to submit the required supporting documents and licences.", notes: [[-13, "Action note", "Le client doit joindre les justificatifs requis et les licences correspondantes."]] },
  { ref: 15, title: "Bulk salary file rejected for a formatting error", short: "Bulk salary file rejected", type: "Client case", stage: "Closed", pri: "Medium", att: "Monitoring", product: "E-banking portal", impact: "Client impact", clients: ["Agro-Savane SA"], region: "ALL", teams: ["Operations", "IT"], accountable: "Patrick Ilunga", target: -10, opened: -40, request: "Le fichier de paie mensuel est rejeté par le portail depuis la mise à jour du format.", summary: "Closed: file template corrected and confirmed by the client.", notes: [[-9, "Decision", "Gabarit corrigé, deux paies passées sans rejet. Dossier clos avec l'accord du client."]] },
];

export const DEMO_REFS: RefLists = {
  provinces: [...DRC_PROVINCES, "Lubumbashi", "Kolwezi", "Goma", "Matadi", "Kisangani"],
  contractStatuses: ["In progress", "Contract validated", "Relationship closed"],
  domains: ["Cash Management", "Commerce International"],
  products: ["SWIFT payments", "MT940 statements", "Time deposits", "E-banking portal", "Payment certificates", "E-receipts", "Account statements", "Core banking", "Reporting", "Trade finance"],
  teams: ["IT", "Business", "Operations", "Risk", "Data", "RM", "Commerce International"],
  people: [
    { name: "Hervé Malonda", team: "IT" },
    { name: "Mechack Lutumba", team: "IT" },
    { name: "Clarisse Mbuyi", team: "Business" },
    { name: "Louise Kanza", team: "Business" },
    { name: "Patrick Ilunga", team: "Operations" },
    { name: "Samuel Nkosi", team: "RM" },
    { name: "Odile Tshimanga", team: "Commerce International" },
  ],
  clients: ["Aurelis Télécom", "Brasseries Kimya", "Minéra Katala", "Agro-Savane SA", "Transports Mbila", "Fonderies du Sud", "Cimenterie Lukala", "Cuivres de Kolwa", "Logistique Dilolo", "Coopérative Virunga Café", "Port Sec de Matadi", "Sucrière du Bas-Fleuve", "Scieries de la Lindi", "Station Limete Nord"],
  segments: ["Corporate", "PSI", "SME"],
  regions: ["ALL", "HO"],
};

/** Builds the demo data set relative to `today`, with three past reviews so that trends are visible. */
export function buildDemo(today = isoDay()): DataSet {
  const at = (d: number) => `${addDays(today, d)}T09:00:00.000Z`;
  const items: Item[] = [];
  const journal: JournalEntry[] = [];
  const actions: Action[] = [];
  for (const s of SEEDS) {
    const id = uid();
    const item: Item = {
      id, ref: s.ref, domain: s.domain ?? "Cash Management", title: s.title, shortTitle: s.short, type: s.type, stage: s.stage, status: "Open",
      priority: s.pri, attention: s.att, product: s.product, impactNature: s.impact,
      clientScope: s.clients ? "Named clients" : "Multiple clients", clients: s.clients ?? [], segments: s.segments ?? [], region: s.region,
      leadTeam: s.teams[0], involvedTeams: s.teams, accountable: s.accountable,
      targetDate: s.target === undefined ? undefined : addDays(today, s.target), openedDate: addDays(today, s.opened),
      crRefs: s.cr ?? [], request: s.request, executiveSummary: s.summary, excoAsk: s.ask, holdReason: s.hold,
      createdAt: at(s.opened), updatedAt: at(s.notes.at(-1)?.[0] ?? s.opened),
    };
    item.status = deriveStatus(item);
    if (item.status === "Closed") item.closedAt = at(-9);
    for (const k of Object.keys(item) as (keyof Item)[]) if (item[k] === undefined) delete item[k];
    items.push(item);
    for (const [d, kind, text] of s.notes) journal.push({ id: uid(), itemId: id, date: at(d), kind, text });
    for (const [description, owner, due, done] of s.actions ?? [])
      actions.push({ id: uid(), itemId: id, description, owner, dueDate: due === null ? undefined : addDays(today, due), status: done ? "Done" : "Open" });
  }

  const snap = (edit: (m: Map<number, Item>) => void): Item[] => {
    const m = new Map(items.map((i) => [i.ref, structuredClone(i)]));
    edit(m);
    return [...m.values()];
  };
  const set = (m: Map<number, Item>, ref: number, patch: Partial<Item>) => {
    const next = { ...m.get(ref)!, ...patch };
    next.status = deriveStatus(next);
    if (next.status !== "Closed") delete next.closedAt;
    m.set(ref, next);
  };
  const untarget = (m: Map<number, Item>, refs: number[]) => refs.forEach((r) => { const i = m.get(r)!; delete i.targetDate; });

  const r3 = snap((m) => {
    set(m, 15, { stage: "Under analysis" });
    set(m, 7, { priority: "Medium", attention: "Decision needed" });
    set(m, 3, { priority: "High" });
    set(m, 10, { attention: "Decision needed" });
    untarget(m, [1, 7, 10]);
    m.delete(11);
  });
  const r2 = snap((m) => {
    set(m, 15, { stage: "Opened" });
    set(m, 7, { priority: "Medium", attention: "Monitoring" });
    set(m, 3, { priority: "High", attention: "Decision needed" });
    set(m, 1, { priority: "High" });
    set(m, 10, { attention: "Decision needed" });
    untarget(m, [1, 6, 7, 9, 10, 12]);
    [11, 12, 13].forEach((r) => m.delete(r));
  });
  const r1 = snap((m) => {
    set(m, 3, { priority: "High", attention: "Decision needed" });
    set(m, 1, { priority: "High", attention: "Decision needed" });
    set(m, 7, { priority: "Medium", attention: "Monitoring" });
    for (const i of m.values()) delete i.targetDate;
    [5, 11, 12, 13, 15].forEach((r) => m.delete(r));
  });
  const mk = (asOf: number, snapshot: Item[], managementActions: string[]): Review => ({ id: uid(), asOf: addDays(today, asOf), title: "Client impact review", presenter: "Product and sales quality manager", managementActions, snapshot, createdAt: at(asOf) });
  const reviews = [
    mk(-56, r1, ["Confirm accountable owners and target dates for all open items.", "Review progress every two weeks until the backlog is reduced."]),
    mk(-35, r2, ["Confirm accountable owners and target dates for all open items.", "Prioritize CR finalization for the reporting enhancements.", "Review progress every two weeks until the backlog is reduced."]),
    mk(-14, r3, ["Confirm accountable owners and target dates for the items still missing them.", "Escalate the SWIFT payments issue until service stability is confirmed.", "Prioritize CR finalization, UAT and regression testing, and go-live decisions.", "Review progress every two weeks until the open-item backlog is materially reduced."]),
  ];
  return { items, journal, actions, reviews, contracts: demoContracts(today), refs: structuredClone(DEMO_REFS), settings: { ...DEFAULT_SETTINGS, bankName: "Banque Démo" }, views: [] };
}
