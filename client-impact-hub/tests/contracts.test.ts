import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { DexieRepository } from "../src/data/dexieRepository";
import { MemoryRepository } from "../src/data/memoryRepository";
import { clearedCount, contractStats, currentStep, demoContracts, isBlocked, isFullyCleared, parseStatusCell, parseStepCell, saveContract, statusKind, whereLabel } from "../src/domain/contracts";
import { removeRefValue, renameRefValue } from "../src/domain/ops";
import { DataSetSchema } from "../src/domain/schema";
import { buildDemo } from "../src/domain/demo";
import { emptyDataSet } from "../src/domain/types";
import { buildContractPreview, commitContractImport, contractWorkbookBytes, hasContractSheet } from "../src/excel/contracts";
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

describe("contract statistics", () => {
  const list = demoContracts("2026-12-07");
  it("demo contracts are valid and consistent", () => {
    expect(DataSetSchema.safeParse(buildDemo("2026-12-07")).success).toBe(true);
    const s = contractStats(list);
    expect(s.total).toBe(list.length);
    expect(s.cleared + s.blocked + s.inFlight).toBe(list.length);
    expect(s.cleared).toBe(list.filter(isFullyCleared).length);
    for (const step of s.byStep) expect(Object.values(step.counts).reduce((a, b) => a + b, 0)).toBe(list.length);
    expect(s.byProvince.reduce((n, p) => n + p.total, 0)).toBe(list.length);
    expect(s.byStatus.reduce((n, p) => n + p.count, 0)).toBe(list.length);
  });
  it("counts outcomes from the status, not from the steps", () => {
    const s = contractStats(list);
    expect(s.validated + s.progress + s.closed).toBe(list.length);
    expect(s.validated).toBe(list.filter((c) => c.status === "Contract validated").length);
    // A contract can be validated although some step cells are empty, as in the client's sheet.
    const early = list.find((c) => c.client === "Port Sec de Matadi")!;
    expect([statusKind(early.status), clearedCount(early)]).toEqual(["validated", 2]);
    expect(s.byProvince.reduce((n, p) => n + p.validated, 0)).toBe(s.validated);
  });
  it("locates where a contract sits", () => {
    const done = list.find((c) => c.client === "Aurelis Télécom")!;
    expect([clearedCount(done), currentStep(done), whereLabel(done)]).toEqual([4, null, "All steps cleared"]);
    expect(isBlocked(list.find((c) => c.client === "Fonderies du Sud")!)).toBe(true);
    expect(whereLabel(list.find((c) => c.client === "Transports Mbila")!)).toBe("With Compliance → Legal");
    expect(whereLabel(list.find((c) => c.client === "Station Limete Nord")!)).toBe("Relationship closed");
  });
});

describe("reading the STATUS cell", () => {
  it("maps the final statuses of the sheet", () => {
    expect(parseStatusCell("CONTRAT VALIDE")).toEqual({ status: "Contract validated", mapped: true });
    expect(parseStatusCell("Contrat validé")).toEqual({ status: "Contract validated", mapped: true });
    expect(parseStatusCell("RELATION CLOTUREE")).toEqual({ status: "Relationship closed", mapped: true });
    expect(parseStatusCell("")).toEqual({ status: "In progress", mapped: true });
  });
  it("reads a hand-off chain as in progress and keeps it as the routing", () => {
    expect(parseStatusCell("LEGAL→AML→FISCALITE")).toEqual({ status: "In progress", routing: "LEGAL → AML → FISCALITE", mapped: true });
    expect(parseStatusCell("RM J. Exemple\n→CLIENT")).toEqual({ status: "In progress", routing: "RM J. Exemple → CLIENT", mapped: true });
    expect(parseStatusCell("RM X -> LEGAL").routing).toBe("RM X → LEGAL");
  });
  it("keeps an unknown wording as its own status", () => {
    expect(parseStatusCell("Suspendu")).toEqual({ status: "Suspendu", mapped: false });
    expect([statusKind("Suspendu"), statusKind("Contrat signé"), statusKind("Dossier rejeté")]).toEqual(["progress", "validated", "closed"]);
  });
});

const HEADERS = ["N°", "PROVINCE", "CLIENT", "VISITE DE PROSPECTION", "EVALUATION DE RISQUE", "AVIS CONFORMITE", "AVIS JURIDIQUE", "STATUS"];
function sheet(rows: unknown[][]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Suivi des contrats"], [], HEADERS, ...rows]), "CONTRATS");
  return readWorkbook(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })));
}

describe("contracts Excel import", () => {
  // Same shape as the client's sheet: OK or empty in the step columns, upper-case text, multi-line cells.
  const wb = sheet([
    [1, "KINSHASA", "STATION\nGOMBE", "OK", "OK", "", "", "RELATION CLOTUREE"],
    [2, "KINSHASA", "DEPOT KINTAMBO", "OK", "OK", "OK", "OK", "CONTRAT VALIDE"],
    [3, "KINSHASA", "CLE DES CHAMPS", "OK", "OK", "", "", "CONTRAT VALIDE"],
    [4, "KINSHASA", "STATION LEMBA", "OK", "", "", "", "LEGAL→AML→FISCALITE"],
    [5, "LUBUMBASHI", "ETS EXEMPLE", "OK", "", "", "", "RM J. Exemple\n→CLIENT"],
    [6, "", "", "", "", "", "", ""],
  ]);

  it("finds the sheet below a title row and maps every column", () => {
    expect(hasContractSheet(wb)).toBe(true);
    const p = buildContractPreview(wb, { mode: "replace", existing: emptyDataSet() });
    expect(p.rows).toHaveLength(5);
    const [a, b, c, d, e] = p.rows.map((r) => r.contract);
    expect(a).toMatchObject({ ref: 1, province: "Kinshasa", client: "STATION GOMBE", status: "Relationship closed" });
    expect(a.steps).toEqual({ prospection: { state: "Cleared" }, risk: { state: "Cleared" }, compliance: { state: "Pending" }, legal: { state: "Pending" } });
    expect(b).toMatchObject({ status: "Contract validated" });
    expect(Object.values(b.steps).every((s) => s.state === "Cleared")).toBe(true);
    expect(c.status).toBe("Contract validated");
    expect(d).toMatchObject({ status: "In progress", routing: "LEGAL → AML → FISCALITE" });
    expect(e).toMatchObject({ province: "Lubumbashi", status: "In progress", routing: "RM J. Exemple → CLIENT" });
    expect(a.routing).toBeUndefined();
    expect(p.rows.every((r) => r.toCheck.length === 0)).toBe(true);
    expect(p.rows[0].changes).toEqual(expect.arrayContaining([{ field: "Province", before: "KINSHASA", after: "Kinshasa" }, { field: "Status", before: "RELATION CLOTUREE", after: "Relationship closed" }]));
    expect(p.rows[3].changes).toContainEqual({ field: "Status", before: "LEGAL→AML→FISCALITE", after: "In progress, with LEGAL → AML → FISCALITE" });
    // Routing chains never become referential statuses.
    expect(p.newRefs.contractStatuses).toEqual([]);
    expect(p.newRefs.provinces).toEqual(["Lubumbashi"]);
    expect(p.newRefs.clients).toHaveLength(5);
  });

  it("flags a step wording it does not know", () => {
    const p = buildContractPreview(sheet([[1, "Kinshasa", "Client A", "OK", "Voir avec le DG", "", "", ""]]), { mode: "replace", existing: emptyDataSet() });
    expect(p.rows[0].toCheck).toEqual(["Risk assessment"]);
    expect(p.rows[0].contract.steps.risk).toEqual({ state: "In progress", note: "Voir avec le DG" });
  });

  it("commits, skips duplicates on merge and replaces on demand", async () => {
    const repo = new MemoryRepository();
    expect(await commitContractImport(repo, buildContractPreview(wb, { mode: "replace", existing: await repo.loadAll() }))).toBe(5);
    let data = await repo.loadAll();
    expect(data.contracts).toHaveLength(5);
    expect(data.refs.provinces).toContain("Lubumbashi");
    expect(data.refs.contractStatuses).toEqual(["In progress", "Contract validated", "Relationship closed"]);

    const more = sheet([[2, "Kinshasa", "DEPOT KINTAMBO", "OK", "OK", "OK", "OK", "CONTRAT VALIDE"], [2, "Kisangani", "SCIERIE EXEMPLE", "OK", "", "", "", "RM X→LEGAL"]]);
    const merge = buildContractPreview(more, { mode: "merge", existing: data });
    expect(merge.rows[0].skipReason).toMatch(/Already in the hub/);
    expect(merge.rows[1].contract.ref).toBe(6);
    await commitContractImport(repo, merge);
    data = await repo.loadAll();
    expect(data.contracts.map((c) => c.ref).sort()).toEqual([1, 2, 3, 4, 5, 6]);

    await commitContractImport(repo, buildContractPreview(more, { mode: "replace", existing: data }));
    expect((await repo.loadAll()).contracts.map((c) => c.client).sort()).toEqual(["DEPOT KINTAMBO", "SCIERIE EXEMPLE"]);
  });

  it("exports the sheet the way it is kept, and imports it back identically", () => {
    const demo = buildDemo("2026-12-07");
    const out = readWorkbook(contractWorkbookBytes(demo.contracts));
    const cells = XLSX.utils.sheet_to_json(out.Sheets.CONTRATS) as Record<string, unknown>[];
    expect(cells.find((r) => r.CLIENT === "Aurelis Télécom")!.STATUS).toBe("CONTRAT VALIDE");
    expect(cells.find((r) => r.CLIENT === "Station Limete Nord")!.STATUS).toBe("RELATION CLOTUREE");
    expect(cells.find((r) => r.CLIENT === "Brasseries Kimya")!.STATUS).toBe("Legal→AML→Tax");
    const back = buildContractPreview(out, { mode: "replace", existing: { contracts: [], refs: demo.refs } });
    expect(back.rows).toHaveLength(demo.contracts.length);
    for (const r of back.rows) {
      const src = demo.contracts.find((c) => c.ref === r.contract.ref)!;
      expect(r.contract).toMatchObject({ province: src.province, client: src.client, status: src.status });
      expect(r.contract.routing).toBe(src.routing);
      for (const k of ["prospection", "risk", "compliance", "legal"] as const) {
        expect(r.contract.steps[k].state).toBe(src.steps[k].state);
        expect(r.contract.steps[k].date).toBe(src.steps[k].date);
      }
      expect(r.toCheck).toEqual([]);
    }
  });
});

describe.each([["memory", () => new MemoryRepository()], ["dexie", () => new DexieRepository(`contracts-${Math.random()}`)]] as const)("contracts storage (%s)", (_n, make) => {
  it("creates, updates and deletes contracts, and keeps referentials consistent", async () => {
    const repo = make();
    const steps = demoContracts("2026-12-07")[2].steps;
    const a = await saveContract(repo, { province: "Kinshasa", client: "Aurelis Télécom", status: "In progress", steps });
    const b = await saveContract(repo, { province: "Lualaba", client: "Cuivres de Kolwa", status: "Contract validated", steps });
    expect([a.ref, b.ref]).toEqual([1, 2]);
    const routed = await saveContract(repo, { ...a, routing: "Legal -> AML" });
    expect(routed.routing).toBe("Legal -> AML");
    const updated = await saveContract(repo, { ...a, routing: "Legal → AML", status: "Contract validated" });
    expect([updated.id, updated.ref, updated.status, updated.createdAt, updated.routing]).toEqual([a.id, 1, "Contract validated", a.createdAt, undefined]);
    await expect(saveContract(repo, { province: "Kinshasa", client: " ", status: "", steps })).rejects.toThrow(/client/);

    await expect(removeRefValue(repo, "provinces", "Kinshasa")).rejects.toThrow(/used by 1 record/);
    await renameRefValue(repo, "provinces", "Kinshasa", "Kinshasa (ville)");
    await renameRefValue(repo, "contractStatuses", "Contract validated", "Contrat validé");
    let data = await repo.loadAll();
    expect(data.contracts.find((c) => c.id === a.id)).toMatchObject({ province: "Kinshasa (ville)", status: "Contrat validé" });
    expect(data.contracts.find((c) => c.id === b.id)!.status).toBe("Contrat validé");

    await repo.deleteContracts([a.id]);
    data = await repo.loadAll();
    expect(data.contracts.map((c) => c.id)).toEqual([b.id]);
    await repo.replaceAll(buildDemo("2026-12-07"));
    expect((await repo.loadAll()).contracts).toHaveLength(14);
  });
});
