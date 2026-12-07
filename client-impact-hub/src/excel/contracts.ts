// Excel import and export for customers and contracts.
// Customers are the source: the contracts import only links lines to customer records that already exist.
import * as XLSX from "xlsx";
import type { Repository } from "../data/repository";
import { emptySteps, normalizeContract, parseStepCell } from "../domain/contracts";
import { findCustomer, resolveContracts } from "../domain/customers";
import { findRef } from "../domain/ops";
import { ContractSchema } from "../domain/schema";
import { CONTRACT_STEPS, type Contract, type Customer, type DataSet, type RefLists } from "../domain/types";
import { cleanText, dayOf, fmtDate, normKey, nowIso, uid } from "../domain/util";
import { headKey, parseDate, titleCase } from "./normalize";

type Cell = string | number | boolean | Date | null | undefined;
const HEAD = { ref: ["n", "no", "num", "numero", "id"], province: ["province"], client: ["client", "clients", "customer"], status: ["status", "statut"] };

interface Sheet { name: string; rows: Cell[][]; head: number; keys: string[] }

/** A sheet with PROVINCE and CLIENT headers; `steps` also requires the validation columns. */
function findSheet(wb: XLSX.WorkBook, steps: boolean): Sheet | null {
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "", blankrows: true }) as Cell[][];
    for (let r = 0; r < Math.min(rows.length, 25); r++) {
      const keys = rows[r].map(headKey);
      const base = keys.includes("province") && keys.some((k) => HEAD.client.includes(k));
      const hasSteps = keys.some((k) => k.includes("prospection") || k.includes("conformite") || k.includes("juridique"));
      if (base && (!steps || hasSteps)) return { name, rows, head: r, keys };
    }
  }
  return null;
}
const col = (s: Sheet, names: string[]) => s.keys.findIndex((k) => names.includes(k));

export const hasContractSheet = (wb: XLSX.WorkBook) => findSheet(wb, true) !== null;
export const hasCustomerSheet = (wb: XLSX.WorkBook) => findSheet(wb, false) !== null;

// ---------------------------------------------------------------- customers

export interface CustomerRow {
  line: number;
  name: string;
  province: string;
  /** new: will be created. exists: already a record, left untouched. */
  state: "new" | "exists";
  /** Set when the sheet's province differs from the existing record's (the record is kept as is). */
  conflict?: string;
}

export interface CustomerPreview {
  sheet: string | null;
  rows: CustomerRow[];
  newProvinces: string[];
}

/** Reads the customers (CLIENT and PROVINCE columns) of a sheet. The contracts sheet itself can be used. */
export function buildCustomerPreview(wb: XLSX.WorkBook, existing: Pick<DataSet, "customers" | "refs">): CustomerPreview {
  const sheet = findSheet(wb, false);
  if (!sheet) return { sheet: null, rows: [], newProvinces: [] };
  const cClient = col(sheet, HEAD.client), cProv = col(sheet, HEAD.province);
  const rows: CustomerRow[] = [];
  const seen = new Set<string>();
  const newProvinces: string[] = [];
  for (let r = sheet.head + 1; r < sheet.rows.length; r++) {
    const name = cleanText(sheet.rows[r][cClient]).replace(/\n/g, " ");
    if (!name || seen.has(normKey(name))) continue;
    seen.add(normKey(name));
    const raw = titleCase(cleanText(sheet.rows[r][cProv]));
    const province = findRef(existing.refs.provinces ?? [], raw) ?? findRef(newProvinces, raw) ?? raw;
    const hit = findCustomer(existing.customers, name);
    if (hit) rows.push({ line: r + 1, name: hit.name, province: hit.province, state: "exists", conflict: province && normKey(province) !== normKey(hit.province) ? province : undefined });
    else {
      if (province && !findRef(existing.refs.provinces ?? [], province) && !newProvinces.includes(province)) newProvinces.push(province);
      rows.push({ line: r + 1, name, province, state: "new" });
    }
  }
  return { sheet: sheet.name, rows, newProvinces };
}

export async function commitCustomerImport(repo: Repository, preview: CustomerPreview): Promise<number> {
  const data = await repo.loadAll();
  const now = nowIso();
  const fresh: Customer[] = preview.rows
    .filter((r) => r.state === "new" && !findCustomer(data.customers, r.name))
    .map((r) => ({ id: uid(), name: r.name, province: r.province, createdAt: now, updatedAt: now }));
  const refs: RefLists = { ...data.refs, provinces: [...(data.refs.provinces ?? []), ...preview.newProvinces.filter((p) => !findRef(data.refs.provinces ?? [], p))] };
  if (refs.provinces.length !== (data.refs.provinces ?? []).length) await repo.saveRefs(refs);
  if (fresh.length) await repo.putCustomers(fresh);
  return fresh.length;
}

// ---------------------------------------------------------------- contracts

export interface ContractRow {
  sheet: string;
  line: number;
  contract: Contract;
  /** Customer as written in the sheet, and the record it was matched to (null when there is none). */
  clientText: string;
  customer: Customer | null;
  /** Step cells whose wording was not recognised: imported as "In progress", original text kept as a note. */
  toCheck: string[];
  changes: { field: string; before: string; after: string }[];
  skipReason?: string;
  /** True when the line is skipped only because its customer has no record yet. */
  unknownCustomer?: boolean;
}

export interface ContractPreview {
  mode: "merge" | "replace";
  sheet: string | null;
  rows: ContractRow[];
  newStatuses: string[];
}

export function buildContractPreview(wb: XLSX.WorkBook, opts: { mode: "merge" | "replace"; existing: Pick<DataSet, "contracts" | "customers" | "refs"> }): ContractPreview {
  const sheet = findSheet(wb, true);
  const newStatuses: string[] = [];
  if (!sheet) return { mode: opts.mode, sheet: null, rows: [], newStatuses };
  const stepCol = (header: string) => sheet.keys.indexOf(headKey(header));
  const cRef = col(sheet, HEAD.ref), cProv = col(sheet, HEAD.province), cClient = col(sheet, HEAD.client), cStatus = col(sheet, HEAD.status);
  const existing = opts.mode === "merge" ? opts.existing.contracts : [];
  const used = new Set(existing.map((c) => c.ref));
  const seen = new Set<string>();
  const now = nowIso();
  const rows: ContractRow[] = [];
  const statuses = opts.existing.refs.contractStatuses ?? [];

  for (let r = sheet.head + 1; r < sheet.rows.length; r++) {
    const cells = sheet.rows[r];
    const clientText = cleanText(cells[cClient]).replace(/\n/g, " ");
    if (!clientText) continue;
    const customer = findCustomer(opts.existing.customers, clientText) ?? null;
    const row: ContractRow = { sheet: sheet.name, line: r + 1, contract: null as unknown as Contract, clientText, customer, toCheck: [], changes: [] };
    const steps = emptySteps();
    for (const s of CONTRACT_STEPS) {
      const c = stepCol(s.header);
      if (c < 0) continue;
      const parsed = parseStepCell(cells[c], parseDate);
      steps[s.key] = parsed.step;
      if (!parsed.recognised) row.toCheck.push(s.label);
    }
    // The status keeps the sheet's wording; an existing spelling of the same status is reused.
    const rawStatus = cleanText(cells[cStatus]).replace(/\n/g, " ");
    const status = findRef(statuses, rawStatus) ?? findRef(newStatuses, rawStatus) ?? rawStatus;
    if (status && status !== rawStatus) row.changes.push({ field: "Status", before: rawStatus, after: status });
    const wanted = Number(cells[cRef]);
    const ref = Number.isInteger(wanted) && wanted > 0 ? wanted : 0;
    const contract: Contract = { id: uid(), ref, customerId: customer?.id ?? "", steps, status, createdAt: now, updatedAt: now };

    if (!customer) {
      row.unknownCustomer = true;
      row.skipReason = "This customer has no record yet. Create it in Customers first";
    } else {
      // The province always comes from the customer record. A different value in the sheet is reported, not applied.
      const sheetProvince = titleCase(cleanText(cells[cProv]));
      if (sheetProvince && normKey(sheetProvince) !== normKey(customer.province)) row.changes.push({ field: "Province", before: `${sheetProvince} (sheet)`, after: `${customer.province || "not set"} (customer record)` });
      const key = `${ref}|${customer.id}`;
      const dup = existing.find((e) => e.ref === ref && e.customerId === customer.id);
      if (dup) row.skipReason = `Already in the hub as contract ${dup.ref}`;
      else if (seen.has(key)) row.skipReason = "Duplicate line in the file";
      seen.add(key);
    }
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
      else if (status && !findRef(statuses, status) && !newStatuses.includes(status)) newStatuses.push(status);
    }
    row.contract = normalizeContract(contract);
    rows.push(row);
  }
  return { mode: opts.mode, sheet: sheet.name, rows, newStatuses };
}

export async function commitContractImport(repo: Repository, preview: ContractPreview): Promise<number> {
  const contracts = preview.rows.filter((r) => !r.skipReason).map((r) => r.contract);
  const data = await repo.loadAll();
  const add = preview.newStatuses.filter((v) => !findRef(data.refs.contractStatuses ?? [], v));
  if (add.length) await repo.saveRefs({ ...data.refs, contractStatuses: [...(data.refs.contractStatuses ?? []), ...add] });
  if (preview.mode === "replace" && data.contracts.length) await repo.deleteContracts(data.contracts.map((c) => c.id));
  await repo.putContracts(contracts);
  return contracts.length;
}

const stepCell = (s: Contract["steps"][keyof Contract["steps"]]): string => {
  // Written the way the sheet is kept: "OK" for a cleared step.
  const word = { Pending: "", Cleared: "OK", "In progress": "EN COURS", Rejected: "DEFAVORABLE" }[s.state];
  return [word, s.date ? dayOf(s.date) : "", s.note ?? ""].filter(Boolean).join(", ");
};

/** Same columns as the client's sheet. Client and province are read from the customer records. */
export function contractWorkbookBytes(contracts: Contract[], customers: Customer[]): Uint8Array<ArrayBuffer> {
  const empty = Object.fromEntries(CONTRACT_STEPS.map((s) => [s.header, ""]));
  const rows = resolveContracts(contracts, customers).sort((a, b) => a.ref - b.ref).map((c) => ({
    "N°": c.ref,
    PROVINCE: c.province,
    CLIENT: c.client,
    ...Object.fromEntries(CONTRACT_STEPS.map((s) => [s.header, stepCell(c.steps[s.key])])),
    STATUS: c.status,
  }));
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ "N°": "", PROVINCE: "", CLIENT: "", ...empty, STATUS: "" }]);
  ws["!cols"] = [6, 20, 32, 30, 30, 30, 30, 24].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "CONTRATS");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

export const stepSummary = (s: Contract["steps"][keyof Contract["steps"]]) => [s.state, s.date ? fmtDate(s.date, true) : ""].filter(Boolean).join(", ");
