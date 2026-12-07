import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { makeBackup, parseBackup } from "../src/data/backup";
import { DexieRepository } from "../src/data/dexieRepository";
import { MemoryRepository } from "../src/data/memoryRepository";
import { clearedCount, contractStats, currentStep, demoOnboarding, isBlocked, isFullyCleared, parseStepCell, saveContract, whereLabel } from "../src/domain/contracts";
import { adoptLegacyContracts, deleteCustomer, namesWithoutRecord, resolveContracts, saveCustomer } from "../src/domain/customers";
import { buildDemo } from "../src/domain/demo";
import { removeRefValue, renameRefValue } from "../src/domain/ops";
import { DataSetSchema } from "../src/domain/schema";
import { emptyDataSet } from "../src/domain/types";
import { buildContractPreview, buildCustomerPreview, commitContractImport, commitCustomerImport, contractWorkbookBytes, hasContractSheet, hasCustomerSheet } from "../src/excel/contracts";
import { readWorkbook } from "../src/excel/importExcel";
import { parseDate } from "../src/excel/normalize";

const cell = (v: unknown) => parseStepCell(v, parseDate);

describe("reading a step cell", () => {
  it("treats blanks as pending", () => {
    for (const v of ["", "  ", "-", "N/A", "Pas encore", "non"]) expect(cell(v)).toEqual({ step: { state: "Pending" }, recognised: true });
  });
  it("reads a date as cleared on that date", () => {
    expect(cell("12/11/2026")).toEqual({ step: { state: "Cleared", date: "2026-11-12" }, recognised: true });
    expect(cell(46371)).toEqual({ step: { state: "Cleared", date: "2026-12-15" }, recognised: true });
  });
  it("reads the usual words in French and English", () => {
    for (const v of ["Favorable", "OK", "Fait", "Validé", "conforme", "Effectuée", "Done"]) expect(cell(v).step).toEqual({ state: "Cleared" });
    for (const v of ["En cours", "EN ATTENTE", "In progress"]) expect(cell(v).step).toEqual({ state: "In progress" });
    for (const v of ["Défavorable", "Rejeté", "Non conforme", "KO"]) expect(cell(v).step).toEqual({ state: "Rejected" });
  });
  it("never reads défavorable or non conforme as cleared", () => {
    expect(cell("Avis défavorable").step.state).toBe("Rejected");
    expect(cell("non conforme, pièces manquantes").step.state).toBe("Rejected");
  });
  it("keeps the wording and the date when the cell says more than a keyword", () => {
    expect(cell("Favorable le 03/12/2026")).toEqual({ step: { state: "Cleared", date: "2026-12-03", note: "Favorable le 03/12/2026" }, recognised: true });
    expect(cell("En cours, retour attendu")).toEqual({ step: { state: "In progress", note: "En cours, retour attendu" }, recognised: true });
  });
  it("flags wording it does not recognise instead of guessing", () => {
    expect(cell("Voir avec le DG")).toEqual({ step: { state: "In progress", note: "Voir avec le DG" }, recognised: false });
  });
});

describe("customers are the source of customer data", () => {
  const demo = demoOnboarding("2026-12-07");
  const views = resolveContracts(demo.contracts, demo.customers);

  it("demo data is valid, and a contract stores no customer data of its own", () => {
    expect(DataSetSchema.safeParse(buildDemo("2026-12-07")).success).toBe(true);
    for (const c of demo.contracts) {
      expect(Object.keys(c).sort()).toEqual(["createdAt", "customerId", "id", "ref", "status", "steps", "updatedAt"]);
      expect(demo.customers.some((k) => k.id === c.customerId)).toBe(true);
    }
    expect(demo.customers.length).toBeGreaterThan(demo.contracts.length);
  });

  it("resolves name and province from the record", () => {
    const v = views.find((c) => c.client === "Fonderies du Sud")!;
    expect(v.province).toBe("Haut-Katanga");
    const moved = resolveContracts(demo.contracts, demo.customers.map((k) => (k.name === "Fonderies du Sud" ? { ...k, province: "Lualaba", name: "Fonderies du Sud SA" } : k)));
    expect(moved.find((c) => c.id === v.id)).toMatchObject({ client: "Fonderies du Sud SA", province: "Lualaba" });
    expect(resolveContracts([{ ...demo.contracts[0], customerId: "gone" }], demo.customers)[0]).toMatchObject({ client: "Unknown customer", province: "" });
  });

  it("computes consistent statistics", () => {
    const s = contractStats(views);
    expect(s.total).toBe(views.length);
    expect(s.cleared + s.blocked + s.inFlight).toBe(views.length);
    expect(s.cleared).toBe(views.filter(isFullyCleared).length);
    for (const step of s.byStep) expect(Object.values(step.counts).reduce((a, b) => a + b, 0)).toBe(views.length);
    expect(s.byProvince.reduce((n, p) => n + p.total, 0)).toBe(views.length);
    const done = views.find((c) => c.client === "Aurelis Télécom")!;
    expect([clearedCount(done), currentStep(done), whereLabel(done)]).toEqual([4, null, "All steps cleared"]);
    const blocked = views.find((c) => c.client === "Fonderies du Sud")!;
    expect([isBlocked(blocked), whereLabel(blocked)]).toEqual([true, "Rejected at risk assessment"]);
  });

  it("builds customer records for contracts saved before customers existed", () => {
    const legacy = [
      { id: "a", ref: 1, client: "STATION GOMBE", province: "Kinshasa", steps: demo.contracts[0].steps, status: "CONTRAT VALIDE", createdAt: "2026-12-07", updatedAt: "2026-12-07" },
      { id: "b", ref: 2, client: "station  gombe", province: "Kinshasa", steps: demo.contracts[0].steps, status: "", createdAt: "2026-12-07", updatedAt: "2026-12-07" },
      { id: "c", ref: 3, client: "ETS EXEMPLE", province: "Lubumbashi", steps: demo.contracts[0].steps, status: "", createdAt: "2026-12-07", updatedAt: "2026-12-07" },
    ];
    const out = adoptLegacyContracts({ customers: [], contracts: legacy as never });
    expect(out.changed).toBe(true);
    expect(out.customers.map((k) => [k.name, k.province])).toEqual([["STATION GOMBE", "Kinshasa"], ["ETS EXEMPLE", "Lubumbashi"]]);
    expect(out.contracts[0].customerId).toBe(out.contracts[1].customerId);
    expect(out.contracts.every((c) => !("client" in c) && !("province" in c))).toBe(true);
    expect(adoptLegacyContracts(out).changed).toBe(false);
    // An older backup is accepted and converted the same way.
    const backup = JSON.parse(makeBackup(buildDemo("2026-12-07")));
    backup.data.contracts = legacy;
    delete backup.data.customers;
    const restored = parseBackup(JSON.stringify(backup));
    expect(restored.customers).toHaveLength(2);
    expect(restored.contracts).toHaveLength(3);
  });

  it("lists names used on items that have no record", () => {
    const d = buildDemo("2026-12-07");
    expect(namesWithoutRecord(d.customers, d.items, [...d.refs.clients, "Société Sans Fiche"])).toEqual(["Société Sans Fiche"]);
  });
});

const HEADERS = ["N°", "PROVINCE", "CLIENT", "VISITE DE\nPROSPECTION", "EVALUATION\nDE RISQUE", "AVIS\nCONFORMITE", "AVIS\nJURIDIQUE", "STATUS"];
function sheet(rows: unknown[][]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Suivi des contrats"], [], HEADERS, ...rows]), "CONTRATS");
  return readWorkbook(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })));
}
// Same shape as the client's sheet: OK or empty in the step columns, upper-case text, multi-line cells.
const REAL = [
  [1, "KINSHASA", "STATION\nGOMBE", "OK", "OK", "", "", "RELATION CLOTUREE"],
  [2, "KINSHASA", "DEPOT KINTAMBO", "OK", "OK", "OK", "OK", "CONTRAT VALIDE"],
  [3, "KINSHASA", "STATION LEMBA", "OK", "", "", "", "LEGAL→AML→FISCALITE"],
  [4, "LUBUMBASHI", "ETS EXEMPLE", "OK", "", "", "", "RM J. Exemple\n→CLIENT"],
  [5, "", "", "", "", "", "", ""],
];

describe("Excel import: customers first, then contracts", () => {
  const wb = sheet(REAL);

  it("refuses to create customers from the contracts import", () => {
    expect(hasContractSheet(wb)).toBe(true);
    const p = buildContractPreview(wb, { mode: "replace", existing: emptyDataSet() });
    expect(p.rows).toHaveLength(4);
    expect(p.rows.every((r) => r.unknownCustomer && /no record yet/.test(r.skipReason!))).toBe(true);
    expect(p.rows.map((r) => r.clientText)).toEqual(["STATION GOMBE", "DEPOT KINTAMBO", "STATION LEMBA", "ETS EXEMPLE"]);
  });

  it("creates the customer records from the same sheet, then links the contracts to them", async () => {
    const repo = new MemoryRepository();
    expect(hasCustomerSheet(wb)).toBe(true);
    const cp = buildCustomerPreview(wb, await repo.loadAll());
    expect(cp.rows.map((r) => [r.name, r.province, r.state])).toEqual([["STATION GOMBE", "Kinshasa", "new"], ["DEPOT KINTAMBO", "Kinshasa", "new"], ["STATION LEMBA", "Kinshasa", "new"], ["ETS EXEMPLE", "Lubumbashi", "new"]]);
    expect(cp.newProvinces).toEqual(["Lubumbashi"]);
    expect(await commitCustomerImport(repo, cp)).toBe(4);
    let data = await repo.loadAll();
    expect(data.customers).toHaveLength(4);
    expect(data.refs.provinces).toContain("Lubumbashi");
    // A second import of the same file creates nothing and changes nothing.
    const again = buildCustomerPreview(wb, data);
    expect(again.rows.every((r) => r.state === "exists")).toBe(true);
    expect(await commitCustomerImport(repo, again)).toBe(0);

    const p = buildContractPreview(wb, { mode: "replace", existing: data });
    expect(p.rows.every((r) => !r.skipReason && r.customer)).toBe(true);
    const [a, b, c, d] = p.rows.map((r) => r.contract);
    expect(a.steps).toEqual({ prospection: { state: "Cleared" }, risk: { state: "Cleared" }, compliance: { state: "Pending" }, legal: { state: "Pending" } });
    expect(Object.values(b.steps).every((s) => s.state === "Cleared")).toBe(true);
    // The status keeps the sheet's exact wording.
    expect([a.status, b.status, c.status, d.status]).toEqual(["RELATION CLOTUREE", "CONTRAT VALIDE", "LEGAL→AML→FISCALITE", "RM J. Exemple →CLIENT"]);
    expect(a.customerId).toBe(data.customers.find((k) => k.name === "STATION GOMBE")!.id);
    expect(await commitContractImport(repo, p)).toBe(4);
    data = await repo.loadAll();
    expect(resolveContracts(data.contracts, data.customers).map((v) => [v.ref, v.client, v.province])).toEqual([[1, "STATION GOMBE", "Kinshasa"], [2, "DEPOT KINTAMBO", "Kinshasa"], [3, "STATION LEMBA", "Kinshasa"], [4, "ETS EXEMPLE", "Lubumbashi"]]);
    expect(data.customers).toHaveLength(4);

    // Merge: lines already in the hub are skipped, a used N° is replaced, an unknown customer is refused.
    const more = sheet([[2, "Kinshasa", "DEPOT KINTAMBO", "OK", "OK", "OK", "OK", "CONTRAT VALIDE"], [2, "Kinshasa", "STATION LEMBA", "OK", "OK", "", "", ""], [9, "Goma", "INCONNU SARL", "OK", "", "", "", ""]]);
    const merge = buildContractPreview(more, { mode: "merge", existing: data });
    expect(merge.rows[0].skipReason).toMatch(/Already in the hub/);
    expect(merge.rows[1].contract.ref).toBe(5);
    expect(merge.rows[2].unknownCustomer).toBe(true);
    expect(await commitContractImport(repo, merge)).toBe(1);
    expect((await repo.loadAll()).contracts.map((c) => c.ref).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("uses the record's province and reports a different one in the sheet", async () => {
    const repo = new MemoryRepository();
    await saveCustomer(repo, { name: "Station Gombe", province: "Kongo Central" });
    const data = await repo.loadAll();
    const p = buildContractPreview(sheet([REAL[0]]), { mode: "replace", existing: data });
    expect(p.rows[0].customer?.name).toBe("Station Gombe");
    expect(p.rows[0].changes).toContainEqual({ field: "Province", before: "Kinshasa (sheet)", after: "Kongo Central (customer record)" });
    const cp = buildCustomerPreview(sheet([REAL[0]]), data);
    expect(cp.rows[0]).toMatchObject({ state: "exists", province: "Kongo Central", conflict: "Kinshasa" });
  });

  it("flags a step wording it does not know", async () => {
    const repo = new MemoryRepository();
    await saveCustomer(repo, { name: "Client A", province: "Kinshasa" });
    const p = buildContractPreview(sheet([[1, "Kinshasa", "Client A", "OK", "Voir avec le DG", "", "", ""]]), { mode: "replace", existing: await repo.loadAll() });
    expect(p.rows[0].toCheck).toEqual(["Risk assessment"]);
  });

  it("exports the sheet from the records, and imports it back identically", () => {
    const demo = buildDemo("2026-12-07");
    const out = readWorkbook(contractWorkbookBytes(demo.contracts, demo.customers));
    const cells = XLSX.utils.sheet_to_json(out.Sheets.CONTRATS) as Record<string, unknown>[];
    expect(cells[0]).toMatchObject({ "N°": 1, PROVINCE: "Kinshasa", CLIENT: "Aurelis Télécom", STATUS: "Signed" });
    expect(String(cells[0]["VISITE DE PROSPECTION"])).toMatch(/^OK/);
    const back = buildContractPreview(out, { mode: "replace", existing: { contracts: [], customers: demo.customers, refs: demo.refs } });
    expect(back.rows).toHaveLength(demo.contracts.length);
    for (const r of back.rows) {
      const src = demo.contracts.find((c) => c.ref === r.contract.ref)!;
      expect(r.contract).toMatchObject({ customerId: src.customerId, status: src.status });
      for (const k of ["prospection", "risk", "compliance", "legal"] as const) {
        expect(r.contract.steps[k].state).toBe(src.steps[k].state);
        expect(r.contract.steps[k].date).toBe(src.steps[k].date);
      }
      expect([r.toCheck, r.skipReason]).toEqual([[], undefined]);
    }
  });
});

let n = 0;
describe.each([["memory", () => new MemoryRepository()], ["dexie", () => new DexieRepository(`onboarding-${n++}`)]] as const)("customers and contracts storage (%s)", (_n, make) => {
  it("creates records, attaches contracts, and keeps everything consistent", async () => {
    const repo = make();
    const steps = demoOnboarding("2026-12-07").contracts[2].steps;
    const gombe = await saveCustomer(repo, { name: "Station Gombe", province: "Kinshasa", segment: "Corporate" });
    const kolwa = await saveCustomer(repo, { name: "Cuivres de Kolwa", province: "Lualaba" });
    await expect(saveCustomer(repo, { name: " station  gombe ", province: "Kinshasa" })).rejects.toThrow(/already exists/);
    await expect(saveCustomer(repo, { name: "Sans Province", province: "" })).rejects.toThrow(/province/);

    const a = await saveContract(repo, { customerId: gombe.id, status: "In progress", steps });
    const b = await saveContract(repo, { customerId: kolwa.id, status: "Signed", steps });
    expect([a.ref, b.ref]).toEqual([1, 2]);
    await expect(saveContract(repo, { customerId: "nobody", status: "", steps })).rejects.toThrow(/Customers/);
    const updated = await saveContract(repo, { ...a, status: "Signed" });
    expect([updated.id, updated.ref, updated.status, updated.createdAt]).toEqual([a.id, 1, "Signed", a.createdAt]);

    // Editing the record is what changes the contract's customer data.
    await saveCustomer(repo, { ...gombe, name: "Station Gombe SA", province: "Kongo Central" });
    let data = await repo.loadAll();
    expect(resolveContracts(data.contracts, data.customers).find((v) => v.id === a.id)).toMatchObject({ client: "Station Gombe SA", province: "Kongo Central" });

    await expect(deleteCustomer(repo, gombe.id)).rejects.toThrow(/has 1 contract/);
    await expect(removeRefValue(repo, "provinces", "Lualaba")).rejects.toThrow(/used by 1 record/);
    await renameRefValue(repo, "provinces", "Lualaba", "Lualaba (Kolwezi)");
    await renameRefValue(repo, "contractStatuses", "Signed", "Signé");
    data = await repo.loadAll();
    expect(data.customers.find((k) => k.id === kolwa.id)!.province).toBe("Lualaba (Kolwezi)");
    expect(data.contracts.map((c) => c.status)).toEqual(["Signé", "Signé"]);

    await repo.deleteContracts([a.id]);
    await deleteCustomer(repo, gombe.id);
    data = await repo.loadAll();
    expect([data.customers.map((k) => k.id), data.contracts.map((c) => c.id)]).toEqual([[kolwa.id], [b.id]]);
    await repo.replaceAll(buildDemo("2026-12-07"));
    data = await repo.loadAll();
    expect([data.customers.length, data.contracts.length]).toEqual([16, 14]);
  });
});

describe("local database upgrade", () => {
  it("gives customer records to contracts stored by the previous version", async () => {
    const name = `legacy-${Date.now()}`;
    const old = new Dexie(name);
    old.version(1).stores({ items: "id, ref, domain, status", journal: "id, itemId, date", actions: "id, itemId, status", reviews: "id, asOf", views: "id", kv: "key" });
    old.version(2).stores({ contracts: "id, ref, province, status" });
    const steps = demoOnboarding("2026-12-07").contracts[0].steps;
    await old.table("contracts").bulkPut([
      { id: "a", ref: 1, client: "STATION GOMBE", province: "Kinshasa", steps, status: "CONTRAT VALIDE", createdAt: "2026-12-07", updatedAt: "2026-12-07" },
      { id: "b", ref: 2, client: "ETS EXEMPLE", province: "Lubumbashi", steps, status: "", createdAt: "2026-12-07", updatedAt: "2026-12-07" },
    ]);
    old.close();
    const repo = new DexieRepository(name);
    const first = await repo.loadAll();
    expect(resolveContracts(first.contracts, first.customers).map((v) => [v.client, v.province])).toEqual([["STATION GOMBE", "Kinshasa"], ["ETS EXEMPLE", "Lubumbashi"]]);
    const second = await repo.loadAll();
    expect(second.customers.map((k) => k.id)).toEqual(first.customers.map((k) => k.id));
  });
});
