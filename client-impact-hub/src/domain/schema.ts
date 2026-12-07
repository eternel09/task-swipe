import { z } from "zod";
import { ATTENTIONS, CLIENT_SCOPES, DEFAULT_REFS, IMPACT_NATURES, ITEM_TYPES, JOURNAL_KINDS, PRIORITIES, STATUSES, STEP_STATES } from "./types";
import { isValidStage } from "./lifecycle";

const iso = z.string().min(8);

export const ItemSchema = z
  .object({
    id: z.string().min(1),
    ref: z.number().int().positive(),
    domain: z.string().min(1, "Domain is required"),
    title: z.string().min(1, "Title is required"),
    shortTitle: z.string().min(1, "Short title is required").max(32, "Short title is limited to 32 characters"),
    type: z.enum(ITEM_TYPES),
    stage: z.string().min(1),
    status: z.enum(STATUSES),
    priority: z.enum(PRIORITIES).optional(),
    attention: z.enum(ATTENTIONS).optional(),
    product: z.string().optional(),
    impactNature: z.enum(IMPACT_NATURES).optional(),
    clientScope: z.enum(CLIENT_SCOPES),
    clients: z.array(z.string()),
    segments: z.array(z.string()),
    region: z.string().optional(),
    leadTeam: z.string(),
    involvedTeams: z.array(z.string()),
    accountable: z.string().optional(),
    targetDate: iso.optional(),
    openedDate: iso.optional(),
    crRefs: z.array(z.string()),
    request: z.string(),
    executiveSummary: z.string(),
    excoAsk: z.string().optional(),
    holdReason: z.string().optional(),
    suggested: z.array(z.enum(["type", "product"])).optional(),
    createdAt: iso,
    updatedAt: iso,
    closedAt: iso.optional(),
  })
  .refine((i) => isValidStage(i.type, i.stage), { message: "Stage does not belong to the item type", path: ["stage"] });

export const JournalSchema = z.object({
  id: z.string().min(1),
  itemId: z.string().min(1),
  date: iso,
  author: z.string().optional(),
  kind: z.enum(JOURNAL_KINDS),
  text: z.string(),
});

export const ActionSchema = z.object({
  id: z.string().min(1),
  itemId: z.string().min(1),
  description: z.string().min(1),
  owner: z.string(),
  dueDate: iso.optional(),
  status: z.enum(["Open", "Done"]),
  doneAt: iso.optional(),
});

export const ReviewSchema = z.object({
  id: z.string().min(1),
  asOf: iso,
  title: z.string(),
  presenter: z.string().optional(),
  managementActions: z.array(z.string()),
  snapshot: z.array(ItemSchema),
  createdAt: iso,
});

const StepSchema = z.object({ state: z.enum(STEP_STATES), date: iso.optional(), note: z.string().optional() });

export const CustomerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1, "Customer name is required"),
  province: z.string(),
  segment: z.string().optional(),
  relationshipManager: z.string().optional(),
  notes: z.string().optional(),
  createdAt: iso,
  updatedAt: iso,
});

export const ContractSchema = z.object({
  id: z.string().min(1),
  ref: z.number().int().positive(),
  customerId: z.string().min(1, "Customer is required"),
  steps: z.object({ prospection: StepSchema, risk: StepSchema, compliance: StepSchema, legal: StepSchema }),
  status: z.string(),
  notes: z.string().optional(),
  createdAt: iso,
  updatedAt: iso,
});

export const RefListsSchema = z.object({
  // Added with the contracts module: older backups do not have them.
  provinces: z.array(z.string()).default(() => [...DEFAULT_REFS.provinces]),
  contractStatuses: z.array(z.string()).default(() => [...DEFAULT_REFS.contractStatuses]),
  domains: z.array(z.string()),
  products: z.array(z.string()),
  teams: z.array(z.string()),
  people: z.array(z.object({ name: z.string(), team: z.string() })),
  clients: z.array(z.string()),
  segments: z.array(z.string()),
  regions: z.array(z.string()),
});

export const SettingsSchema = z.object({
  bankName: z.string(),
  logo: z.string().optional(),
  roleLabel: z.string(),
  roleSubLabel: z.string(),
  staleDays: z.number().int().min(1).max(365),
  portfolioColumns: z.array(z.string()).optional(),
});

const FiltersSchema = z.record(z.string(), z.string().optional());

export const SavedViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  mode: z.enum(["table", "status", "stage"]),
  filters: FiltersSchema,
});

export const DataSetSchema = z.object({
  items: z.array(ItemSchema),
  journal: z.array(JournalSchema),
  actions: z.array(ActionSchema),
  reviews: z.array(ReviewSchema),
  customers: z.array(CustomerSchema).default([]),
  contracts: z.array(ContractSchema).default([]),
  refs: RefListsSchema,
  settings: SettingsSchema,
  views: z.array(SavedViewSchema).default([]),
});

export const BackupSchema = z.object({
  app: z.literal("client-impact-hub"),
  version: z.number().int(),
  exportedAt: iso,
  data: DataSetSchema,
});

/** Turns a Zod error into a short readable list ("items[3].stage: ..."). */
export function explainZod(err: z.ZodError, max = 5): string {
  const lines = err.issues.slice(0, max).map((i) => `${i.path.join(".") || "file"}: ${i.message}`);
  if (err.issues.length > max) lines.push(`and ${err.issues.length - max} more`);
  return lines.join("; ");
}
