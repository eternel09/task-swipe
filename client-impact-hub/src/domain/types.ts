// Core data model. Every screen, export and slide is derived from these records.

export const PRIORITIES = ["Critical", "High", "Medium"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ATTENTIONS = ["Immediate escalation", "Decision needed", "Monitoring"] as const;
export type Attention = (typeof ATTENTIONS)[number];

export const STATUSES = ["Open", "In progress", "On hold", "Closed"] as const;
export type Status = (typeof STATUSES)[number];

export const ITEM_TYPES = ["Client case", "Problem", "Enhancement", "Project"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const IMPACT_NATURES = ["Productivity", "Service quality", "Client impact", "Reputational risk"] as const;
export type ImpactNature = (typeof IMPACT_NATURES)[number];

export const CLIENT_SCOPES = ["Multiple clients", "Named clients"] as const;
export type ClientScope = (typeof CLIENT_SCOPES)[number];

export type SuggestedField = "type" | "product";

export interface Item {
  id: string;
  ref: number;
  domain: string;
  title: string;
  shortTitle: string;
  type: ItemType;
  stage: string;
  /** Derived from stage (and holdReason). Never edited directly. */
  status: Status;
  /** Optional only so that an import never has to invent a value: unset raises the "To classify" alert. */
  priority?: Priority;
  attention?: Attention;
  product?: string;
  impactNature?: ImpactNature;
  clientScope: ClientScope;
  clients: string[];
  segments: string[];
  region?: string;
  leadTeam: string;
  involvedTeams: string[];
  accountable?: string;
  targetDate?: string;
  openedDate?: string;
  crRefs: string[];
  request: string;
  executiveSummary: string;
  excoAsk?: string;
  /** Manual hold: when set, status is "On hold" whatever the stage. */
  holdReason?: string;
  /** Fields whose value was proposed by the import and not yet confirmed. */
  suggested?: SuggestedField[];
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
}

export const JOURNAL_KINDS = ["Update", "IT comment", "Action note", "Decision"] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number];

export interface JournalEntry {
  id: string;
  itemId: string;
  date: string;
  author?: string;
  kind: JournalKind;
  text: string;
}

export interface Action {
  id: string;
  itemId: string;
  description: string;
  owner: string;
  dueDate?: string;
  status: "Open" | "Done";
  doneAt?: string;
}

export interface Review {
  id: string;
  asOf: string;
  title: string;
  presenter?: string;
  managementActions: string[];
  snapshot: Item[];
  createdAt: string;
}

export interface Person {
  name: string;
  team: string;
}

export const STEP_STATES = ["Pending", "In progress", "Cleared", "Rejected"] as const;
export type StepState = (typeof STEP_STATES)[number];

/** The four validations a client contract goes through, in order. */
export const CONTRACT_STEPS = [
  { key: "prospection", label: "Prospecting visit", header: "VISITE DE PROSPECTION" },
  { key: "risk", label: "Risk assessment", header: "EVALUATION DE RISQUE" },
  { key: "compliance", label: "Compliance opinion", header: "AVIS CONFORMITE" },
  { key: "legal", label: "Legal opinion", header: "AVIS JURIDIQUE" },
] as const;
export type ContractStepKey = (typeof CONTRACT_STEPS)[number]["key"];

export interface ContractStep {
  state: StepState;
  date?: string;
  /** Free comment. On import, the original cell text is kept here. */
  note?: string;
}

export interface Contract {
  id: string;
  ref: number;
  province: string;
  client: string;
  steps: Record<ContractStepKey, ContractStep>;
  status: string;
  /** While in progress: who holds the file and where it goes next, e.g. "Legal → AML → Tax". */
  routing?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

/** Status values the hub understands out of the box (the list stays editable in Settings). */
export const CONTRACT_STATUS = { progress: "In progress", validated: "Contract validated", closed: "Relationship closed" } as const;

export interface RefLists {
  provinces: string[];
  contractStatuses: string[];
  domains: string[];
  products: string[];
  teams: string[];
  people: Person[];
  clients: string[];
  segments: string[];
  regions: string[];
}

export type RefListKey = Exclude<keyof RefLists, "people">;
export type ItemRefKey = Exclude<RefListKey, "provinces" | "contractStatuses">;

export interface Settings {
  bankName: string;
  /** Logo as a data URL, stored locally. */
  logo?: string;
  roleLabel: string;
  roleSubLabel: string;
  staleDays: number;
  portfolioColumns?: string[];
}

export interface PortfolioFilters {
  search?: string;
  domain?: string;
  type?: string;
  priority?: string;
  attention?: string;
  status?: string;
  team?: string;
  product?: string;
  client?: string;
  alert?: string;
}

export interface SavedView {
  id: string;
  name: string;
  mode: "table" | "status" | "stage";
  filters: PortfolioFilters;
}

export interface DataSet {
  items: Item[];
  journal: JournalEntry[];
  actions: Action[];
  reviews: Review[];
  contracts: Contract[];
  refs: RefLists;
  settings: Settings;
  views: SavedView[];
}

export const DEFAULT_SETTINGS: Settings = {
  bankName: "",
  roleLabel: "Product and sales quality",
  roleSubLabel: "Cash Management",
  staleDays: 14,
};

export const DRC_PROVINCES = [
  "Kinshasa", "Kongo Central", "Kwango", "Kwilu", "Mai-Ndombe", "Équateur", "Mongala", "Nord-Ubangi", "Sud-Ubangi", "Tshuapa",
  "Tshopo", "Bas-Uele", "Haut-Uele", "Ituri", "Nord-Kivu", "Sud-Kivu", "Maniema", "Haut-Katanga", "Haut-Lomami", "Lualaba",
  "Tanganyika", "Kasaï", "Kasaï-Central", "Kasaï-Oriental", "Lomami", "Sankuru",
];

export const DEFAULT_REFS: RefLists = {
  provinces: [...DRC_PROVINCES],
  contractStatuses: [CONTRACT_STATUS.progress, CONTRACT_STATUS.validated, CONTRACT_STATUS.closed],
  domains: ["Cash Management", "Commerce International"],
  products: [],
  teams: ["IT", "Business", "Operations", "Risk", "Data", "RM", "Commerce International"],
  people: [],
  clients: [],
  segments: ["Corporate", "PSI", "SME"],
  regions: ["ALL", "HO"],
};

export const emptyDataSet = (): DataSet => ({
  items: [],
  journal: [],
  actions: [],
  reviews: [],
  contracts: [],
  refs: structuredClone(DEFAULT_REFS),
  settings: { ...DEFAULT_SETTINGS },
  views: [],
});
