import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { DexieRepository } from "../src/data/dexieRepository";
import { MemoryRepository } from "../src/data/memoryRepository";
import { clearedCount, contractStats, currentStep, demoContracts, isBlocked, isFullyCleared, parseStepCell, saveContract, whereLabel } from "../src/domain/contracts";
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
  it("locates where a contract sits", () => {
    const signed = list.find((c) => c.client === "Aurelis Télécom")!;
    expect([clearedCount(signed), currentStep(signed), whereLabel(signed)]).toEqual([4, null, "All steps cleared"]);
    const blocked = list.find((c) => c.client === "Fonderies du Sud")!;
    expect(isBlocked(blocked)).toBe(true);
    expect(whereLabel(blocked)).toBe("Rejected at risk assessment");
    expect(whereLabel(list.find((c) => c.client === "Transports Mbila")!)).toBe("In progress: compliance opinion");
  });
});

const HEADERS = ["N°", "PROVINCE", "CLIENT", "VISITE DE PROSPECTION", "EVALUATION DE RISQUE", "AVIS CONFORMITE", "AVIS JURIDIQUE", "STATUS"];
function sheet(rows: unknown[][]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Suivi des contrats"], [], HEADERS, ...rows]), "CONTRATS");
  return readWorkbook(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })));
}

describe("contracts Excel import", () => {
  const wb = sheet([
    [1, "KINSHASA", "Aurelis Télécom", "12/10/2026", "Favorable", "OK", "Favorable", "SIGNE"],
    [2, "haut-katanga", "Fonderies du Sud", "Fait", "Défavorable", "", "", "Rejeté"],
    [3, "Lualaba", "Cuivres de Kolwa", "OK", "En cours", "Voir avec le DG", "", "En cours"],
    [4, "", "", "", "", "", "", ""],
  ]);

  it("finds the sheet below a title row and maps every column", () => {
    expect(hasContractSheet(wb)).toBe(true);
    const p = buildContractPreview(wb, { mode: "replace", existing: emptyDataSet() });
    expect(p.rows).toHaveLength(3);
    const [a, b, c] = p.rows.map((r) => r.contract);
    expect(a).toMatchObject({ ref: 1, province: "Kinshasa", client: "Aurelis Télécom", status: "SIGNE" });
    expect(a.steps).toEqual({ prospection: { state: "Cleared", date: "2026-10-12" }, risk: { state: "Cleared" }, compliance: { state: "Cleared" }, legal: { state: "Cleared" } });
    expect(b.province).toBe("Haut-Katanga");
    expect(b.steps.risk.state).toBe("Rejected");
    expect(b.steps.compliance.state).toBe("Pending");
    expect(c.steps.compliance).toEqual({ state: "In progress", note: "Voir avec le DG" });
    expect(p.rows[2].toCheck).toEqual(["Compliance opinion"]);
    expect(p.rows[0].changes).toContainEqual({ field: "Province", before: "KINSHASA", after: "Kinshasa" });
    expect(p.newRefs.provinces).toEqual([]);
    expect(p.newRefs.contractStatuses).toEqual(["SIGNE", "Rejeté", "En cours"]);
    expect(p.newRefs.clients).toEqual(["Aurelis Télécom", "Fonderies du Sud", "Cuivres de Kolwa"]);
  });

  it("keeps the STATUS cell exactly as written in the sheet", () => {
    const p = buildContractPreview(sheet([
      [1, "KINSHASA", "STATION\nGOMBE", "OK", "OK", "", "", "RELATION CLOTUREE"],
      [2, "KINSHASA", "DEPOT KINTAMBO", "OK", "OK", "OK", "OK", "CONTRAT VALIDE"],
      [3, "LUBUMBASHI", "STATION LEMBA", "OK", "", "", "", "LEGAL→AML→FISCALITE"],
      [4, "KINSHASA", "CVS EXEMPLE", "OK", "", "", "", "RM J. Exemple\n→CLIENT"],
    ]), { mode: "replace", existing: emptyDataSet() });
    expect(p.rows.map((r) => r.contract.status)).toEqual(["RELATION CLOTUREE", "CONTRAT VALIDE", "LEGAL→AML→FISCALITE", "RM J. Exemple →CLIENT"]);
    expect(p.rows.map((r) => r.contract.client)).toEqual(["STATION GOMBE", "DEPOT KINTAMBO", "STATION LEMBA", "CVS EXEMPLE"]);
    expect(p.rows.map((r) => r.contract.province)).toEqual(["Kinshasa", "Kinshasa", "Lubumbashi", "Kinshasa"]);
    expect(p.rows[0].contract.steps.risk.state).toBe("Cleared");
    expect(p.rows.every((r) => r.toCheck.length === 0)).toBe(true);
    expect(p.newRefs.contractStatuses).toEqual(["RELATION CLOTUREE", "CONTRAT VALIDE", "LEGAL→AML→FISCALITE", "RM J. Exemple →CLIENT"]);
  });

  it("commits, skips duplicates on merge and replaces on demand", async () => {
    const repo = new MemoryRepository();
    expect(await commitContractImport(repo, buildContractPreview(wb, { mode: "replace", existing: await repo.loadAll() }))).toBe(3);
    let data = await repo.loadAll();
    expect(data.contracts).toHaveLength(3);
    expect(data.refs.clients).toContain("Cuivres de Kolwa");

    const more = sheet([[1, "Kinshasa", "Aurelis Télécom", "OK", "OK", "OK", "OK", "Signe"], [1, "Tshopo", "Scieries de la Lindi", "OK", "", "", "", "En cours"]]);
    const merge = buildContractPreview(more, { mode: "merge", existing: data });
    expect(merge.rows[0].skipReason).toMatch(/Already in the hub/);
    expect(merge.rows[1].contract.ref).toBe(4);
    await commitContractImport(repo, merge);
    data = await repo.loadAll();
    expect(data.contracts.map((c) => c.ref).sort()).toEqual([1, 2, 3, 4]);

    await commitContractImport(repo, buildContractPreview(more, { mode: "replace", existing: data }));
    expect((await repo.loadAll()).contracts.map((c) => c.client).sort()).toEqual(["Aurelis Télécom", "Scieries de la Lindi"]);
  });

  it("exports a sheet that imports back identically", () => {
    const demo = buildDemo("2026-12-07");
    const back = buildContractPreview(readWorkbook(contractWorkbookBytes(demo.contracts)), { mode: "replace", existing: { contracts: [], refs: demo.refs } });
    expect(back.rows).toHaveLength(demo.contracts.length);
    for (const r of back.rows) {
      const src = demo.contracts.find((c) => c.ref === r.contract.ref)!;
      expect(r.contract).toMatchObject({ province: src.province, client: src.client, status: src.status });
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
    const b = await saveContract(repo, { province: "Lualaba", client: "Cuivres de Kolwa", status: "Signed", steps });
    expect([a.ref, b.ref]).toEqual([1, 2]);
    const updated = await saveContract(repo, { ...a, status: "Signed" });
    expect([updated.id, updated.ref, updated.status, updated.createdAt]).toEqual([a.id, 1, "Signed", a.createdAt]);
    await expect(saveContract(repo, { province: "Kinshasa", client: " ", status: "", steps })).rejects.toThrow(/client/);

    await expect(removeRefValue(repo, "provinces", "Kinshasa")).rejects.toThrow(/used by 1 record/);
    await renameRefValue(repo, "provinces", "Kinshasa", "Kinshasa (ville)");
    await renameRefValue(repo, "contractStatuses", "Signed", "Signé");
    let data = await repo.loadAll();
    expect(data.contracts.find((c) => c.id === a.id)).toMatchObject({ province: "Kinshasa (ville)", status: "Signé" });
    expect(data.contracts.find((c) => c.id === b.id)!.status).toBe("Signé");

    await repo.deleteContracts([a.id]);
    data = await repo.loadAll();
    expect(data.contracts.map((c) => c.id)).toEqual([b.id]);
    await repo.replaceAll(buildDemo("2026-12-07"));
    expect((await repo.loadAll()).contracts).toHaveLength(14);
  });
});
