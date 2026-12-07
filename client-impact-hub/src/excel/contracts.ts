// Excel import and export of the contracts sheet.
import * as XLSX from "xlsx";
import type { Repository } from "../data/repository";
import { emptySteps, normalizeContract, parseStatusCell, parseStepCell, statusKind } from "../domain/contracts";
import { findRef } from "../domain/ops";
import { ContractSchema } from "../domain/schema";
import { CONTRACT_STEPS, type Contract, type DataSet, type RefLists } from "../domain/types";
import { cleanText, dayOf, fmtDate, normKey, nowIso, uid } from "../domain/util";
import { headKey, parseDate, titleCase } from "./normalize";

export interface ContractRow {
  sheet: string;
  line: number;
  contract: Contract;
  /** Step cells whose wording was not recognised: imported as "In progress", original text kept as a note. */
  toCheck: string[];
  changes: { field: string; before: string; after: string }[];
  skipReason?: string;
}

export interface ContractPreview {
  mode: "merge" | "replace";
  sheet: string | null;
  rows: ContractRow[];
  newRefs: { provinces: string[]; contractStatuses: string[]; clients: string[] };
}

type Cell = string | number | boolean | Date | null | undefined;
const HEAD = { ref: ["n", "no", "num", "numero", "id"], province: ["province"], client: ["client", "clients"], status: ["status", "statut"] };

function findSheet(wb: XLSX.WorkBook): { name: string; rows: Cell[][]; head: number } | null {
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "", blankrows: true }) as Cell[][];
    for (let r = 0; r < Math.min(rows.length, 25); r++) {
      const keys = rows[r].map(headKey);
      if (keys.includes("province") && keys.some((k) => HEAD.client.includes(k)) && keys.some((k) => k.includes("prospection") || k.includes("conformite") || k.includes("juridique"))) return { name, rows, head: r };
    }
  }
  return null;
}

export const hasContractSheet = (wb: XLSX.WorkBook) => findSheet(wb) !== null;

export function buildContractPreview(wb: XLSX.WorkBook, opts: { mode: "merge" | "replace"; existing: Pick<DataSet, "contracts" | "refs"> }): ContractPreview {
  const found = findSheet(wb);
  const newRefs = { provinces: [] as string[], contractStatuses: [] as string[], clients: [] as string[] };
  if (!found) return { mode: opts.mode, sheet: null, rows: [], newRefs };
  const keys = found.rows[found.head].map(headKey);
  const col = (names: string[]) => keys.findIndex((k) => names.includes(k));
  const stepCol = (header: string) => keys.indexOf(headKey(header));
  const cRef = col(HEAD.ref), cProv = col(HEAD.province), cClient = col(HEAD.client), cStatus = col(HEAD.status);
  const existing = opts.mode === "merge" ? opts.existing.contracts : [];
  const used = new Set(existing.map((c) => c.ref));
  const seen = new Set<string>();
  const now = nowIso();
  const rows: ContractRow[] = [];
  const refs = opts.existing.refs;

  const canon = (key: keyof typeof newRefs, raw: string, row: ContractRow, field: string): string => {
    if (!raw) return raw;
    const pretty = key === "clients" ? raw : titleCase(raw);
    const hit = findRef((refs as RefLists)[key] ?? [], pretty) ?? findRef(newRefs[key], pretty);
    const value = hit ?? pretty;
    if (!hit) newRefs[key].push(value);
    if (value !== raw) row.changes.push({ field, before: raw, after: value });
    return value;
  };

  /** The hub's own statuses are added to the list silently when an older list lacks them. */
  const canonStatus = (value: string): string => {
    const hit = findRef(refs.contractStatuses ?? [], value) ?? findRef(newRefs.contractStatuses, value);
    if (!hit) newRefs.contractStatuses.push(value);
    return hit ?? value;
  };

  for (let r = found.head + 1; r < found.rows.length; r++) {
    const cells = found.rows[r];
    const client = cleanText(cells[cClient]).replace(/\n/g, " ");
    if (!client) continue;
    const row: ContractRow = { sheet: found.name, line: r + 1, contract: null as unknown as Contract, toCheck: [], changes: [] };
    const steps = emptySteps();
    for (const s of CONTRACT_STEPS) {
      const c = stepCol(s.header);
      if (c < 0) continue;
      const parsed = parseStepCell(cells[c], parseDate);
      steps[s.key] = parsed.step;
      if (!parsed.recognised) row.toCheck.push(s.label);
    }
    const wanted = Number(cells[cRef]);
    const ref = Number.isInteger(wanted) && wanted > 0 ? wanted : 0;
    const rawStatus = cleanText(cells[cStatus]).replace(/\n/g, " ");
    const st = parseStatusCell(rawStatus);
    const status = st.mapped ? canonStatus(st.status) : canon("contractStatuses", st.status, row, "Status");
    if (st.mapped && rawStatus && rawStatus !== status) row.changes.push({ field: "Status", before: rawStatus, after: st.routing ? `${status}, with ${st.routing}` : status });
    const contract: Contract = {
      id: uid(), ref,
      province: canon("provinces", cleanText(cells[cProv]), row, "Province"),
      client: canon("clients", client, row, "Client"),
      steps,
      status,
      routing: st.routing,
      createdAt: now, updatedAt: now,
    };
    const key = `${ref}|${normKey(client)}`;
    const dup = existing.find((e) => e.ref === ref && normKey(e.client) === normKey(client));
    if (dup) row.skipReason = `Already in the hub as contract ${dup.ref}`;
    else if (seen.has(key)) row.skipReason = "Duplicate line in the file";
    seen.add(key);
    if (!row.skipReason) {
      if (!contract.ref || used.has(contract.ref)) {
        let next = 1;
        while (used.has(next)) next++;
        if (contract.ref) row.changes.push({ field: "N°", before: `${contract.ref} (already used)`, after: String(next) });
        contract.ref = next;
      }
      used.add(contract.ref);
      const check = ContractSchema.safeParse(normalizeContract(contract));
      if (!check.success) row.skipReason = `Invalid line: ${check.error.issues.map((i) => i.message).join(", ")}`;
    }
    row.contract = normalizeContract(contract);
    rows.push(row);
  }
  const kept = rows.filter((r) => !r.skipReason).map((r) => r.contract);
  newRefs.provinces = newRefs.provinces.filter((v) => kept.some((c) => c.province === v));
  newRefs.contractStatuses = newRefs.contractStatuses.filter((v) => kept.some((c) => c.status === v));
  newRefs.clients = newRefs.clients.filter((v) => kept.some((c) => c.client === v));
  return { mode: opts.mode, sheet: found.name, rows, newRefs };
}

export async function commitContractImport(repo: Repository, preview: ContractPreview): Promise<number> {
  const contracts = preview.rows.filter((r) => !r.skipReason).map((r) => r.contract);
  const data = await repo.loadAll();
  const refs: RefLists = { ...data.refs };
  for (const k of ["provinces", "contractStatuses", "clients"] as const) refs[k] = [...(refs[k] ?? []), ...preview.newRefs[k].filter((v) => !findRef(refs[k] ?? [], v))];
  await repo.saveRefs(refs);
  if (preview.mode === "replace" && data.contracts.length) await repo.deleteContracts(data.contracts.map((c) => c.id));
  await repo.putContracts(contracts);
  return contracts.length;
}

const stepCell = (s: Contract["steps"][keyof Contract["steps"]]): string => {
  // Written the way the sheet is kept: "OK" for a cleared step.
  const word = { Pending: "", Cleared: "OK", "In progress": "EN COURS", Rejected: "DEFAVORABLE" }[s.state];
  return [word, s.date ? dayOf(s.date) : "", s.note ?? ""].filter(Boolean).join(", ");
};

/** Writes the status the way the sheet is kept: the routing while in progress, the French wording for final statuses. */
const statusCell = (c: Contract): string => {
  const kind = statusKind(c.status);
  if (kind === "progress") return c.routing ? c.routing.replace(/ → /g, "→") : c.status === "In progress" ? "" : c.status;
  if (c.status === "Contract validated") return "CONTRAT VALIDE";
  if (c.status === "Relationship closed") return "RELATION CLOTUREE";
  return c.status;
};

/** Same columns as the client's sheet, so the export can be edited in Excel and imported again. */
export function contractWorkbookBytes(contracts: Contract[]): Uint8Array<ArrayBuffer> {
  const rows = [...contracts].sort((a, b) => a.ref - b.ref).map((c) => ({
    "N°": c.ref,
    PROVINCE: c.province,
    CLIENT: c.client,
    ...Object.fromEntries(CONTRACT_STEPS.map((s) => [s.header, stepCell(c.steps[s.key])])),
    STATUS: statusCell(c),
  }));
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ "N°": "", PROVINCE: "", CLIENT: "", ...Object.fromEntries(CONTRACT_STEPS.map((s) => [s.header, ""])), STATUS: "" }]);
  ws["!cols"] = [6, 20, 32, 30, 30, 30, 30, 16].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "CONTRATS");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

export const stepSummary = (s: Contract["steps"][keyof Contract["steps"]]) => [s.state, s.date ? fmtDate(s.date, true) : ""].filter(Boolean).join(", ");
