// Pure normalisation rules for the Excel import. Covered by tests/normalize.test.ts.
import * as XLSX from "xlsx";
import { firstStage, isValidStage, STAGES } from "../domain/lifecycle";
import { ATTENTIONS, IMPACT_NATURES, ITEM_TYPES, PRIORITIES, type Attention, type ClientScope, type ImpactNature, type ItemType, type Priority } from "../domain/types";
import { cleanText, isoDay, normKey, uniq } from "../domain/util";

/** Header / label key: lower case, no accents, letters and digits only. */
export const headKey = (s: unknown): string => normKey(String(s ?? "")).replace(/[^a-z0-9]/g, "");

const IMPACT_ALIASES: Record<string, ImpactNature> = {
  productivite: "Productivity",
  productivity: "Productivity",
  qualitedeservice: "Service quality",
  servicequality: "Service quality",
  clientimpact: "Client impact",
  impactclient: "Client impact",
  risquereputationnel: "Reputational risk",
  risquereputationnelle: "Reputational risk",
  riquereputationnel: "Reputational risk",
  riquereputationnelle: "Reputational risk",
  risquedereputation: "Reputational risk",
  reputationalrisk: "Reputational risk",
};

export function normalizeImpact(raw: unknown): ImpactNature | undefined {
  const k = headKey(raw);
  if (!k) return undefined;
  return IMPACT_ALIASES[k] ?? IMPACT_NATURES.find((v) => headKey(v) === k);
}

export function normalizePriority(raw: unknown): Priority | undefined {
  const k = headKey(raw);
  const alias: Record<string, Priority> = { critique: "Critical", haute: "High", elevee: "High", moyenne: "Medium", moyen: "Medium" };
  return alias[k] ?? PRIORITIES.find((v) => headKey(v) === k);
}

export function normalizeAttention(raw: unknown): Attention | undefined {
  const k = headKey(raw);
  const alias: Record<string, Attention> = {
    escalation: "Immediate escalation",
    escalade: "Immediate escalation",
    escaladeimmediate: "Immediate escalation",
    decision: "Decision needed",
    decisionrequise: "Decision needed",
    decisionrequired: "Decision needed",
    suivi: "Monitoring",
    monitor: "Monitoring",
  };
  return alias[k] ?? ATTENTIONS.find((v) => headKey(v) === k);
}

export function normalizeType(raw: unknown): ItemType | undefined {
  const k = headKey(raw);
  return ITEM_TYPES.find((v) => headKey(v) === k);
}

/** "Tech & Enhancement" is the Cash Management tracker. Other sources keep their name. */
export function mapDomain(source: unknown): string {
  const k = headKey(source);
  if (!k) return "";
  if (k.includes("tech")) return "Cash Management";
  return titleCase(cleanText(source));
}

export function titleCase(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s\-/&])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

const TEAM_ALIASES: Record<string, string> = {
  itrun: "IT",
  it: "IT",
  relationshipmanagement: "RM",
  relationshipmanager: "RM",
  relationshipmanagers: "RM",
  rm: "RM",
  ops: "Operations",
};

export function normalizeTeam(raw: string): string {
  const t = cleanText(raw).replace(/\n/g, " ");
  return TEAM_ALIASES[headKey(t)] ?? titleCase(t);
}

/** "IT Run / Business" → lead IT, involved [IT, Business]. */
export function parseOwner(raw: unknown): { lead: string; involved: string[] } {
  const teams = uniq(
    cleanText(raw)
      .split("/")
      .map(normalizeTeam)
      .filter(Boolean),
  );
  return { lead: teams[0] ?? "", involved: teams };
}

const SEGMENTS = ["Corporate", "PSI", "SME"];
const segmentOf = (token: string) => SEGMENTS.find((s) => headKey(s) === headKey(token));

/** "HO/PSI" → region HO, segments [PSI]. */
export function parseRegionSegment(raw: unknown): { region?: string; segments: string[] } {
  const tokens = cleanText(raw)
    .split(/[/,;\n]| - /)
    .map((t) => t.trim())
    .filter(Boolean);
  const segments: string[] = [];
  const regions: string[] = [];
  for (const t of tokens) {
    const seg = segmentOf(t);
    if (seg) segments.push(seg);
    else regions.push(/^all$/i.test(t) ? "ALL" : t.length <= 4 ? t.toUpperCase() : t);
  }
  return { region: regions.join(" / ") || undefined, segments: uniq(segments) };
}

/** "Impact(s) sur plusieurs clients PSI" → Multiple clients + [PSI]; anything else is a list of named clients. */
export function parseClientImpact(raw: unknown): { scope: ClientScope; clients: string[]; segments: string[] } {
  const text = cleanText(raw).replace(/\n/g, " ");
  const flat = normKey(text);
  const multi = flat.match(/impact\s*\(?s?\)?\s*sur\s*plusieurs\s*clients?|multiple(\s+\w+)?\s+clients?|plusieurs\s*clients?/);
  if (multi || !text) {
    const segments = SEGMENTS.filter((s) => new RegExp(`\\b${s}\\b`, "i").test(text));
    return { scope: "Multiple clients", clients: [], segments };
  }
  const clients = uniq(
    text
      .split(/[;,\n]|\s+et\s+|\s+&\s+/i)
      .map((c) => c.trim())
      .filter(Boolean),
  );
  return { scope: "Named clients", clients, segments: [] };
}

/** Excel serial, Date or text → ISO day. "TBD" and blanks → undefined. */
export function parseDate(v: unknown): string | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (v instanceof Date) return isNaN(v.getTime()) ? undefined : isoDay(v);
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d || !d.y) return undefined;
    return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  const s = cleanText(v);
  if (!s || /^(tbd|tbc|n\/?a|-+)$/i.test(s)) return undefined;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  const t = Date.parse(s);
  return isNaN(t) ? undefined : isoDay(new Date(t));
}

/** Imported status → stage of the item type. OPEN gives the initial stage. */
export function parseStatus(raw: unknown, type: ItemType): { stage: string; holdReason?: string; known: boolean } {
  const k = headKey(raw);
  const stages = STAGES[type];
  if (!k || k === "open" || k === "ouvert") return { stage: firstStage(type), known: true };
  if (["closed", "clos", "cloture", "done", "resolved", "ferme"].includes(k)) return { stage: "Closed", known: true };
  if (["inprogress", "encours", "wip", "ongoing"].includes(k)) return { stage: stages[1], known: true };
  if (["onhold", "hold", "enattente", "pending"].includes(k)) return { stage: firstStage(type), holdReason: "On hold in the imported tracker", known: true };
  const exact = stages.find((s) => headKey(s) === k);
  if (exact && isValidStage(type, exact)) return { stage: exact, known: true };
  return { stage: firstStage(type), known: false };
}

export const extractCrRefs = (...texts: unknown[]): string[] => uniq((texts.map((t) => String(t ?? "")).join(" ").match(/\bGDA\d+\b/gi) ?? []).map((s) => s.toUpperCase()));

/** Type proposed from keywords. Always flagged "suggested" until the user confirms it. */
export function suggestType(text: string, hasNamedClient: boolean): ItemType {
  const flat = normKey(text).replace(/\b(pas de|aucun|no|sans)\s+cr\b/g, " ");
  if (/\bcr\b|automatis|\bemettre\b/.test(flat)) return "Enhancement";
  if (/\bprojets?\b|\bprojects?\b/.test(flat)) return "Project";
  if (hasNamedClient) return "Client case";
  return "Problem";
}

const PRODUCT_KEYWORDS: [RegExp, string][] = [
  [/\bmt\s?940\b/, "MT940 statements"],
  [/\bswift\b/, "SWIFT payments"],
  [/depots? a terme|\bdat\b|time deposits?|\btd\b/, "Time deposits"],
  [/passeport|passport/, "Passports"],
  [/attestations?|certificates?/, "Payment certificates"],
  [/recus? electroniques?|e-?receipts?|electronic receipts?/, "E-receipts"],
  [/releves?|statements?/, "Account statements"],
  [/licences?|seguce|trade finance|credit documentaire|letter of credit/, "Trade finance"],
  [/finacle|core banking/, "Core banking"],
  [/\beob\b|e-?banking|portail|portal/, "E-banking portal"],
  [/rapports?|reports?|reporting|dashboard/, "Reporting"],
];

export function suggestProduct(text: string): string | undefined {
  const flat = normKey(text);
  return PRODUCT_KEYWORDS.find(([re]) => re.test(flat))?.[1];
}
