import * as XLSX from "xlsx";
import type { Repository } from "../data/repository";
import { findRef, normalizeItem } from "../domain/ops";
import { ItemSchema } from "../domain/schema";
import type { DataSet, Item, JournalEntry, RefListKey, RefLists, SuggestedField } from "../domain/types";
import { cleanText, makeShortTitle, normKey, nowIso, uid } from "../domain/util";
import {
  extractCrRefs, headKey, mapDomain, normalizeAttention, normalizeImpact, normalizePriority, normalizeType,
  parseClientImpact, parseDate, parseOwner, parseRegionSegment, parseStatus, suggestProduct, suggestType,
} from "./normalize";

export type SheetFormat = "executive" | "domain";

export interface SheetInfo {
  name: string;
  format: SheetFormat | null;
  rows: number;
}

export interface Normalization {
  field: string;
  before: string;
  after: string;
}

export interface ImportRow {
  sheet: string;
  line: number;
  item: Item;
  journal: JournalEntry[];
  normalizations: Normalization[];
  missing: string[];
  suggested: SuggestedField[];
  /** Why the row will not be imported (duplicate, invalid). Empty = imported. */
  skipReason?: string;
  duplicate?: boolean;
}

export interface ImportPreview {
  mode: "merge" | "replace";
  rows: ImportRow[];
  ignoredLines: number;
  newRefs: Record<RefListKey, string[]>;
  warnings: string[];
}

type Cell = string | number | boolean | Date | null | undefined;

export function readWorkbook(data: ArrayBuffer | Uint8Array): XLSX.WorkBook {
  try {
    return XLSX.read(data, { type: "array", cellDates: false });
  } catch {
    throw new Error("This file could not be read as an Excel workbook. Save it as .xlsx in Excel and try again.");
  }
}

const aoa = (ws: XLSX.WorkSheet): Cell[][] => XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "", blankrows: true }) as Cell[][];

function findHeaderRow(rows: Cell[][]): { format: SheetFormat; index: number } | null {
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const keys = rows[r].map(headKey);
    if (keys.includes("sn") && keys.some((k) => k.includes("issuedescription"))) return { format: "domain", index: r };
    if (r === 0 && keys.includes("id") && keys.includes("issue")) return { format: "executive", index: 0 };
  }
  return null;
}

export function detectSheets(wb: XLSX.WorkBook): SheetInfo[] {
  return wb.SheetNames.map((name) => {
    const rows = aoa(wb.Sheets[name]);
    const h = findHeaderRow(rows);
    if (!h) return { name, format: null, rows: 0 };
    const col = h.format === "executive" ? rows[h.index].map(headKey).indexOf("issue") : rows[h.index].map(headKey).findIndex((k) => k.includes("issuedescription"));
    const n = rows.slice(h.index + 1).filter((r) => cleanText(r[col])).length;
    return { name, format: h.format, rows: n };
  });
}

/** Executive Tracker first if present, otherwise every recognised domain sheet. */
export function defaultSheets(sheets: SheetInfo[]): string[] {
  const exec = sheets.filter((s) => s.format === "executive");
  return (exec.length ? exec : sheets.filter((s) => s.format === "domain")).map((s) => s.name);
}

interface RawRow {
  sheet: string;
  line: number;
  format: SheetFormat;
  get: (...keys: string[]) => Cell;
}

function rawRows(wb: XLSX.WorkBook, sheet: string): { rows: RawRow[]; ignored: number } {
  const all = aoa(wb.Sheets[sheet]);
  const h = findHeaderRow(all);
  if (!h) return { rows: [], ignored: 0 };
  const keys = all[h.index].map(headKey);
  const out: RawRow[] = [];
  let ignored = 0;
  for (let r = h.index + 1; r < all.length; r++) {
    const cells = all[r];
    const get = (...wanted: string[]): Cell => {
      for (const w of wanted) {
        const i = keys.findIndex((k) => k === w || (w.startsWith("*") && k.includes(w.slice(1))));
        if (i >= 0) return cells[i];
      }
      return "";
    };
    const title = cleanText(get("issue", "*issuedescription"));
    if (!title) {
      if (cells.some((c) => cleanText(c))) ignored++;
      continue;
    }
    out.push({ sheet, line: r + 1, format: h.format, get });
  }
  return { rows: out, ignored };
}

const str = (c: Cell) => cleanText(c instanceof Date ? c.toISOString() : c);

export interface PreviewOptions {
  sheets: string[];
  /** Date of the review: used to date the imported comments. */
  asOf: string;
  mode: "merge" | "replace";
  existing: Pick<DataSet, "items" | "refs">;
}

export function buildPreview(wb: XLSX.WorkBook, opts: PreviewOptions): ImportPreview {
  const existingItems = opts.mode === "merge" ? opts.existing.items : [];
  const refs = opts.existing.refs;
  const newRefs: Record<RefListKey, string[]> = { provinces: [], contractStatuses: [], domains: [], products: [], teams: [], clients: [], segments: [], regions: [] };
  const rows: ImportRow[] = [];
  const warnings: string[] = [];
  let ignoredLines = 0;
  const usedRefs = new Set(existingItems.map((i) => i.ref));
  const seen = new Map<string, true>();
  const now = nowIso();

  /** Canonical referential spelling; records brand-new values to add on commit. */
  const canon = (key: RefListKey, value: string, norms: Normalization[], field: string): string => {
    if (!value) return value;
    const found = findRef(refs[key], value) ?? findRef(newRefs[key], value);
    if (found) {
      if (found !== value) norms.push({ field, before: value, after: found });
      return found;
    }
    newRefs[key].push(value);
    return value;
  };

  for (const sheet of opts.sheets) {
    if (!wb.Sheets[sheet]) continue;
    const { rows: raws, ignored } = rawRows(wb, sheet);
    ignoredLines += ignored;
    for (const raw of raws) {
      const norms: Normalization[] = [];
      const missing: string[] = [];
      const suggested: SuggestedField[] = [];
      const note = (field: string, before: string, after: string) => {
        if (before && before !== after) norms.push({ field, before, after });
      };

      const title = str(raw.get("issue", "*issuedescription")).replace(/\n/g, " ");
      const request = str(raw.get("enhancementrequested"));
      const itComment = str(raw.get("itbusinesscomments", "itcomments", "comments", "*comments"));
      const actionNote = str(raw.get("detailedaction", "actionstobedone"));
      const summary = str(raw.get("decisionnextaction"));

      // Domain
      const rawSource = raw.format === "executive" ? str(raw.get("source")) : sheet;
      let domain = mapDomain(rawSource);
      if (raw.format === "executive") note("Domain", rawSource, domain);
      domain = canon("domains", domain, norms, "Domain");
      if (!domain) missing.push("Domain");

      // Priority, attention, impact
      const rawPri = str(raw.get("priority"));
      const priority = normalizePriority(rawPri);
      if (priority) note("Priority", rawPri, priority);
      else missing.push(rawPri ? `Priority ("${rawPri}" not recognised)` : "Priority");

      const rawAtt = str(raw.get("managementattention"));
      const attention = normalizeAttention(rawAtt);
      if (attention) note("Attention", rawAtt, attention);
      else missing.push(rawAtt ? `Attention ("${rawAtt}" not recognised)` : "Attention");

      const rawImpact = str(raw.get("impacttype", "naturedelimpact", "natureofimpact"));
      const impactNature = normalizeImpact(rawImpact);
      if (impactNature) note("Impact", rawImpact, impactNature);
      else missing.push(rawImpact ? `Impact ("${rawImpact}" not recognised)` : "Impact");

      // Clients
      const rawClient = str(raw.get("clientimpact"));
      const ci = parseClientImpact(rawClient);
      if (ci.scope === "Multiple clients" && rawClient && !/^multiple clients\b/i.test(rawClient)) note("Clients", rawClient, ["Multiple clients", ...ci.segments].join(", "));
      const clients = ci.clients.map((c) => canon("clients", c, norms, "Client"));

      // Region / segment
      const rawRegion = str(raw.get("regionsegment", "regionssegments", "region"));
      const rs = parseRegionSegment(rawRegion);
      const regionOut = rs.region ? canon("regions", rs.region, norms, "Region") : undefined;
      const segments = [...new Set([...ci.segments, ...rs.segments])].map((s) => canon("segments", s, norms, "Segment"));
      if (rawRegion && (rs.region ?? "") !== rawRegion && [rs.region, ...rs.segments].filter(Boolean).join("/") !== rawRegion) note("Region / segment", rawRegion, [regionOut, ...rs.segments].filter(Boolean).join(" + "));

      // Owner
      const rawOwner = str(raw.get("owner"));
      const own = parseOwner(rawOwner);
      const involved = own.involved.map((t) => canon("teams", t, norms, "Team"));
      const lead = involved[0] ?? "";
      if (rawOwner && rawOwner.split("/").map((t) => t.trim()).join("|") !== involved.join("|")) note("Owner", rawOwner, involved.length > 1 ? `${lead} (lead) + ${involved.slice(1).join(", ")}` : lead);
      else missing.push("Owner");

      // Type and product: explicit columns (files exported by the hub) or keyword suggestions.
      const explicitType = normalizeType(raw.get("type"));
      const type = explicitType ?? suggestType([title, request, actionNote].join(" \n "), ci.scope === "Named clients");
      if (!explicitType) suggested.push("type");
      const explicitProduct = str(raw.get("product"));
      let product = explicitProduct || suggestProduct([title, request].join(" "));
      if (product) product = canon("products", product, norms, "Product");
      if (!explicitProduct && product) suggested.push("product");

      // Status / stage
      const rawStatus = str(raw.get("stage")) || str(raw.get("status"));
      const st = parseStatus(rawStatus, type);
      if (!st.known) warnings.push(`${sheet}, line ${raw.line}: status "${rawStatus}" not recognised, set to ${st.stage}.`);

      // Dates
      const rawTarget = raw.get("targetdate");
      const targetDate = parseDate(rawTarget);
      if (!targetDate) missing.push("Target date");
      if (!targetDate && str(rawTarget) && !/^tb[dc]$/i.test(str(rawTarget))) note("Target date", str(rawTarget), "not set");

      const accountable = str(raw.get("accountable", "namedaccountable")) || undefined;
      if (!accountable) missing.push("Accountable");
      if (raw.format === "executive" && !summary) missing.push("Executive summary");

      const wantedRef = Number(raw.get("id", "sn"));
      const shortRaw = str(raw.get("shorttitle"));
      const id = uid();
      const item: Item = {
        id,
        ref: Number.isInteger(wantedRef) && wantedRef > 0 ? wantedRef : 0,
        domain,
        title,
        shortTitle: shortRaw && shortRaw.length <= 32 ? shortRaw : makeShortTitle(title),
        type,
        stage: st.stage,
        status: "Open",
        priority,
        attention,
        product,
        impactNature,
        clientScope: ci.scope,
        clients,
        segments,
        region: regionOut,
        leadTeam: lead,
        involvedTeams: involved,
        accountable,
        targetDate,
        openedDate: parseDate(raw.get("openeddate")),
        crRefs: extractCrRefs(title, request, itComment, actionNote, str(raw.get("crreferences", "crrefs"))),
        request,
        executiveSummary: summary,
        excoAsk: str(raw.get("excoask")) || undefined,
        holdReason: st.holdReason,
        suggested,
        createdAt: now,
        updatedAt: now,
      };

      const row: ImportRow = { sheet, line: raw.line, item, journal: [], normalizations: norms, missing, suggested };

      // Duplicates: same reference and same title, in the hub or earlier in the file.
      const dupKey = `${item.ref}|${normKey(title)}`;
      const inDb = existingItems.find((e) => e.ref === item.ref && normKey(e.title) === normKey(title));
      if (inDb) {
        row.duplicate = true;
        row.skipReason = `Already in the hub as #${inDb.ref}`;
      } else if (seen.has(dupKey)) {
        row.duplicate = true;
        row.skipReason = "Duplicate line in the file";
      }
      seen.set(dupKey, true);

      if (!row.skipReason) {
        if (!item.ref || usedRefs.has(item.ref)) {
          const before = item.ref;
          let next = 1;
          while (usedRefs.has(next)) next++;
          item.ref = next;
          if (before) norms.push({ field: "Reference", before: `#${before} (already used)`, after: `#${next}` });
        }
        usedRefs.add(item.ref);
        row.item = normalizeItem(item);
        row.item.updatedAt = now;
        const check = ItemSchema.safeParse(row.item);
        if (!check.success) row.skipReason = `Invalid line: ${check.error.issues.map((i) => i.message).join(", ")}`;
        if (itComment) row.journal.push({ id: uid(), itemId: id, date: opts.asOf, kind: "IT comment", text: itComment, author: "Import" });
        if (actionNote) row.journal.push({ id: uid(), itemId: id, date: opts.asOf, kind: "Action note", text: actionNote, author: "Import" });
      }
      rows.push(row);
    }
  }

  // Only keep new referential values that an imported row actually uses.
  const kept = rows.filter((r) => !r.skipReason).map((r) => r.item);
  const used: Record<RefListKey, Set<string>> = {
    provinces: new Set(),
    contractStatuses: new Set(),
    domains: new Set(kept.map((i) => i.domain)),
    products: new Set(kept.flatMap((i) => (i.product ? [i.product] : []))),
    teams: new Set(kept.flatMap((i) => i.involvedTeams)),
    clients: new Set(kept.flatMap((i) => i.clients)),
    segments: new Set(kept.flatMap((i) => i.segments)),
    regions: new Set(kept.flatMap((i) => (i.region ? [i.region] : []))),
  };
  for (const k of Object.keys(newRefs) as RefListKey[]) newRefs[k] = newRefs[k].filter((v) => used[k].has(v));

  return { mode: opts.mode, rows, ignoredLines, newRefs, warnings };
}

export const importableRows = (p: ImportPreview) => p.rows.filter((r) => !r.skipReason);

/** Writes the previewed rows. "replace" clears items, journal and actions; reviews and settings are kept. */
export async function commitImport(repo: Repository, preview: ImportPreview): Promise<number> {
  const rows = importableRows(preview);
  const data = await repo.loadAll();
  const refs: RefLists = { ...data.refs };
  for (const k of Object.keys(preview.newRefs) as RefListKey[]) {
    refs[k] = [...refs[k], ...preview.newRefs[k].filter((v) => !findRef(refs[k], v))];
  }
  const items = rows.map((r) => r.item);
  const journal = rows.flatMap((r) => r.journal);
  if (preview.mode === "replace") {
    await repo.replaceAll({ ...data, items, journal, actions: [], refs });
  } else {
    await repo.saveRefs(refs);
    await repo.putItems(items);
    await repo.addJournal(journal);
  }
  return items.length;
}
