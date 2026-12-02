import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { MemoryRepository } from "../src/data/memoryRepository";
import { buildDemo } from "../src/domain/demo";
import { emptyDataSet } from "../src/domain/types";
import { workbookBytes } from "../src/excel/exportExcel";
import { buildPreview, commitImport, defaultSheets, detectSheets, importableRows, readWorkbook } from "../src/excel/importExcel";
import {
  extractCrRefs, mapDomain, normalizeAttention, normalizeImpact, normalizePriority, parseClientImpact, parseDate, parseOwner,
  parseRegionSegment, parseStatus, suggestProduct, suggestType,
} from "../src/excel/normalize";

describe("normalisation", () => {
  it("merges every spelling of the nature of impact", () => {
    for (const v of ["Productivité", "Productivite", "Productivity", "  PRODUCTIVITÉ ", "productivity"]) expect(normalizeImpact(v)).toBe("Productivity");
    for (const v of ["Qualité de service", "Qualite de service", "qualité  de   service"]) expect(normalizeImpact(v)).toBe("Service quality");
    expect(normalizeImpact("Client impact")).toBe("Client impact");
    for (const v of ["Risque réputationnel", "Rique reputationnelle"]) expect(normalizeImpact(v)).toBe("Reputational risk");
    expect(normalizeImpact("")).toBeUndefined();
    expect(normalizeImpact("Something else")).toBeUndefined();
  });
  it("normalises priority and attention", () => {
    expect(normalizePriority(" CRITICAL ")).toBe("Critical");
    expect(normalizePriority("high")).toBe("High");
    expect(normalizePriority("urgent")).toBeUndefined();
    expect(normalizeAttention("IMMEDIATE ESCALATION")).toBe("Immediate escalation");
    expect(normalizeAttention("Decision Needed")).toBe("Decision needed");
    expect(normalizeAttention("monitoring")).toBe("Monitoring");
  });
  it("maps the source to a domain", () => {
    expect(mapDomain("Tech & Enhancement")).toBe("Cash Management");
    expect(mapDomain("TECHS & ISSUES TO SOLVE")).toBe("Cash Management");
    expect(mapDomain("COMMERCE INTERNATIONAL")).toBe("Commerce International");
    expect(mapDomain("Commerce International")).toBe("Commerce International");
  });
  it("splits the owner into lead and involved teams", () => {
    expect(parseOwner("IT Run / Operations")).toEqual({ lead: "IT", involved: ["IT", "Operations"] });
    expect(parseOwner("IT / Relationship Management")).toEqual({ lead: "IT", involved: ["IT", "RM"] });
    expect(parseOwner("Business")).toEqual({ lead: "Business", involved: ["Business"] });
    expect(parseOwner("")).toEqual({ lead: "", involved: [] });
  });
  it("reads client impact", () => {
    expect(parseClientImpact("Impact(s) sur plusieurs clients")).toEqual({ scope: "Multiple clients", clients: [], segments: [] });
    expect(parseClientImpact("Impact(s) sur plusieurs clients (PSI)")).toEqual({ scope: "Multiple clients", clients: [], segments: ["PSI"] });
    expect(parseClientImpact("Aurelis Télécom")).toEqual({ scope: "Named clients", clients: ["Aurelis Télécom"], segments: [] });
    expect(parseClientImpact("Client A, Client B").clients).toEqual(["Client A", "Client B"]);
  });
  it("splits region and segment", () => {
    expect(parseRegionSegment("HO/PSI")).toEqual({ region: "HO", segments: ["PSI"] });
    expect(parseRegionSegment("ALL")).toEqual({ region: "ALL", segments: [] });
    expect(parseRegionSegment("All")).toEqual({ region: "ALL", segments: [] });
    expect(parseRegionSegment("Corporate / SME")).toEqual({ region: undefined, segments: ["Corporate", "SME"] });
    expect(parseRegionSegment("")).toEqual({ region: undefined, segments: [] });
  });
  it("reads target dates and treats TBD as not set", () => {
    expect(parseDate("TBD")).toBeUndefined();
    expect(parseDate("")).toBeUndefined();
    expect(parseDate("15/12/2026")).toBe("2026-12-15");
    expect(parseDate("2026-12-15")).toBe("2026-12-15");
    expect(parseDate(46371)).toBe("2026-12-15");
  });
  it("maps the status to a stage", () => {
    expect(parseStatus("OPEN", "Enhancement")).toMatchObject({ stage: "Need expressed", known: true });
    expect(parseStatus("Closed", "Problem").stage).toBe("Closed");
    expect(parseStatus("UAT", "Enhancement").stage).toBe("UAT");
    expect(parseStatus("Blocked", "Problem")).toMatchObject({ stage: "Identified", known: false });
  });
  it("suggests type, product and extracts CR references", () => {
    expect(suggestType("Automatiser le processus et envoyer un rapport", false)).toBe("Enhancement");
    expect(suggestType("Émettre automatiquement les attestations", false)).toBe("Enhancement");
    expect(suggestType("CR GDA25989 approved", false)).toBe("Enhancement");
    expect(suggestType("Bascule des comptes, projet de migration", false)).toBe("Project");
    expect(suggestType("MT940 availability", true)).toBe("Client case");
    expect(suggestType("Swift services down. Pas de CR nécessaire", false)).toBe("Problem");
    expect(suggestProduct("MT940 availability")).toBe("MT940 statements");
    expect(suggestProduct("Local and international Swift services")).toBe("SWIFT payments");
    expect(suggestProduct("Intérêts des dépôts à terme")).toBe("Time deposits");
    expect(suggestProduct("nothing here")).toBeUndefined();
    expect(extractCrRefs("CR GDA19760 approved", "see gda25989 and GDA19760")).toEqual(["GDA19760", "GDA25989"]);
  });
});

const EXEC_HEADERS = ["ID", "Source", "Priority", "Issue", "Client Impact", "Impact Type", "Region / Segment", "Owner", "Status", "Management Attention", "Decision / Next Action", "Target Date", "IT / Business Comments", "Detailed Action", "Enhancement Requested"];

function trackerWorkbook(): XLSX.WorkBook {
  const exec = [
    EXEC_HEADERS,
    [1, "Tech & Enhancement", "Critical", "Local and international Swift services", "Impact(s) sur plusieurs clients", "Productivité", "ALL", "IT Run / Operations", "OPEN", "Immediate Escalation", "Complete root-cause analysis", "TBD", "Pas de CR nécessaire pour ce cas.", "Le cas reste en observation.", "Restaurer la disponibilité des services Swift."],
    [2, "Tech & Enhancement", "High", "End-of-day pending operations", "Impact(s) sur plusieurs clients", "Qualite de service", "HO", "Business / IT", "OPEN", "Decision Needed", "Finalize and submit CR", "", "Please share the CR.", "Rédaction du CR par la Business.", "Automatiser le processus."],
    [3, "Tech & Enhancement", "High", "MT940 availability", "Aurelis Télécom", "Client impact", "ALL", "IT", "OPEN", "Immediate Escalation", "Correct MT940 configuration", "TBD", "Etude en cours.", "", "Corriger les paramétrages liés au MT940."],
    [4, "Tech & Enhancement", "Medium", "Time deposits: auto-renewal control", "Impact(s) sur plusieurs clients (PSI)", "Productivity", "HO/PSI", "Operations / Relationship Management", "OPEN", "Monitoring", "Complete regression testing", 46371, "", "Tests de non-régression.", "CR GDA19760 approved and implemented."],
    [5, "Commerce International", "Medium", "Licence validation", "Minéra Katala", "Rique reputationnelle", "", "Commerce International", "OPEN", "Monitoring", "Client to submit documents", "TBD", "", "", "Validation des licences."],
    ["", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ];
  const domain = [
    ["TRACKER", "", ""],
    [],
    ["SN", "TECH ISSUE DESCRIPTION", "CLIENT IMPACT", "ENHANCEMENT REQUESTED", "NATURE DE L'IMPACT", "REGIONS SEGMENTS", "STATUS", "IT COMMENTS", "ACTIONS TO BE DONE"],
    [1, "Local and international Swift services", "Impact(s) sur plusieurs clients", "Restaurer les services", "Productivité", "ALL", "OPEN", "Pas de CR", "Observation"],
    [2, "", "", "", "", "", "", "", ""],
    [3, "Certified bank statement download", "Impact(s) sur plusieurs clients PSI", "Relevés certifiés depuis le portail", "Client impact", "ALL", "OPEN", "CR nécessaire", "IT doit permettre le téléchargement"],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Dashboard"], ["Open", 14]]), "DASHBOARD");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(exec), "EXECUTIVE TRACKER");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(domain), "TECHS & ISSUES TO SOLVE");
  return readWorkbook(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })));
}

describe("Excel import", () => {
  const wb = trackerWorkbook();
  const existing = emptyDataSet();

  it("recognises both sheet formats and ignores the others", () => {
    const sheets = detectSheets(wb);
    expect(sheets.map((s) => [s.name, s.format, s.rows])).toEqual([
      ["DASHBOARD", null, 0],
      ["EXECUTIVE TRACKER", "executive", 5],
      ["TECHS & ISSUES TO SOLVE", "domain", 2],
    ]);
    expect(defaultSheets(sheets)).toEqual(["EXECUTIVE TRACKER"]);
  });

  it("maps the Executive Tracker without losing any item", () => {
    const p = buildPreview(wb, { sheets: ["EXECUTIVE TRACKER"], asOf: "2026-11-03", mode: "replace", existing });
    expect(importableRows(p)).toHaveLength(5);
    const [a, b, c, d, e] = p.rows;

    expect(a.item).toMatchObject({
      ref: 1, domain: "Cash Management", priority: "Critical", attention: "Immediate escalation", impactNature: "Productivity",
      clientScope: "Multiple clients", region: "ALL", leadTeam: "IT", involvedTeams: ["IT", "Operations"], status: "Open", stage: "Identified",
      executiveSummary: "Complete root-cause analysis", request: "Restaurer la disponibilité des services Swift.", type: "Problem", product: "SWIFT payments",
    });
    expect(a.item.targetDate).toBeUndefined();
    expect(a.item.suggested).toEqual(["type", "product"]);
    expect(a.journal.map((j) => [j.kind, j.date, j.text])).toEqual([
      ["IT comment", "2026-11-03", "Pas de CR nécessaire pour ce cas."],
      ["Action note", "2026-11-03", "Le cas reste en observation."],
    ]);
    expect(a.normalizations).toEqual(expect.arrayContaining([
      { field: "Domain", before: "Tech & Enhancement", after: "Cash Management" },
      { field: "Impact", before: "Productivité", after: "Productivity" },
      { field: "Attention", before: "Immediate Escalation", after: "Immediate escalation" },
      { field: "Owner", before: "IT Run / Operations", after: "IT (lead) + Operations" },
    ]));
    expect(a.missing).toEqual(expect.arrayContaining(["Target date", "Accountable"]));

    expect(b.item).toMatchObject({ impactNature: "Service quality", type: "Enhancement", stage: "Need expressed", leadTeam: "Business", involvedTeams: ["Business", "IT"] });
    expect(c.item).toMatchObject({ clientScope: "Named clients", clients: ["Aurelis Télécom"], type: "Client case", stage: "Opened", product: "MT940 statements" });
    expect(d.item).toMatchObject({ region: "HO", segments: ["PSI"], targetDate: "2026-12-15", crRefs: ["GDA19760"], involvedTeams: ["Operations", "RM"] });
    expect(e.item).toMatchObject({ domain: "Commerce International", impactNature: "Reputational risk", clients: ["Minéra Katala"] });
    expect(p.newRefs.clients).toEqual(["Aurelis Télécom", "Minéra Katala"]);
    expect(p.newRefs.products).toEqual(expect.arrayContaining(["SWIFT payments", "MT940 statements", "Time deposits"]));
  });

  it("reads domain sheets, skips empty lines and invents no priority", () => {
    const p = buildPreview(wb, { sheets: ["TECHS & ISSUES TO SOLVE"], asOf: "2026-11-03", mode: "replace", existing });
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0].item).toMatchObject({ ref: 1, domain: "Cash Management", impactNature: "Productivity" });
    expect(p.rows[0].item.priority).toBeUndefined();
    expect(p.rows[0].item.attention).toBeUndefined();
    expect(p.rows[0].missing).toEqual(expect.arrayContaining(["Priority", "Attention", "Owner"]));
    expect(p.rows[1].item).toMatchObject({ ref: 3, segments: ["PSI"] });
    expect(p.rows[1].journal).toHaveLength(2);
  });

  it("detects duplicates on merge and reassigns references already used", async () => {
    const repo = new MemoryRepository();
    const first = buildPreview(wb, { sheets: ["EXECUTIVE TRACKER"], asOf: "2026-11-03", mode: "replace", existing: await repo.loadAll() });
    expect(await commitImport(repo, first)).toBe(5);
    let data = await repo.loadAll();
    expect(data.items).toHaveLength(5);
    expect(data.journal).toHaveLength(6);
    expect(data.refs.clients).toEqual(["Aurelis Télécom", "Minéra Katala"]);

    const again = buildPreview(wb, { sheets: ["EXECUTIVE TRACKER", "TECHS & ISSUES TO SOLVE"], asOf: "2026-11-17", mode: "merge", existing: data });
    const dup = again.rows.filter((r) => r.duplicate);
    expect(dup).toHaveLength(6);
    const fresh = importableRows(again);
    expect(fresh).toHaveLength(1);
    expect(fresh[0].item.title).toBe("Certified bank statement download");
    expect(fresh[0].item.ref).toBe(6);
    expect(fresh[0].normalizations).toContainEqual({ field: "Reference", before: "#3 (already used)", after: "#6" });
    await commitImport(repo, again);
    data = await repo.loadAll();
    expect(data.items).toHaveLength(6);
    expect(new Set(data.items.map((i) => i.ref)).size).toBe(6);
  });

  it("reuses the existing referential spelling", () => {
    const withRefs = emptyDataSet();
    withRefs.refs.clients = ["AURELIS TELECOM"];
    const p = buildPreview(wb, { sheets: ["EXECUTIVE TRACKER"], asOf: "2026-11-03", mode: "replace", existing: withRefs });
    expect(p.rows[2].item.clients).toEqual(["AURELIS TELECOM"]);
    expect(p.rows[2].normalizations).toContainEqual({ field: "Client", before: "Aurelis Télécom", after: "AURELIS TELECOM" });
    expect(p.newRefs.clients).toEqual(["Minéra Katala"]);
  });
});

describe("Excel export", () => {
  it("exports a workbook that the import reads back without suggestions", () => {
    const demo = buildDemo("2026-11-17");
    const wb = readWorkbook(workbookBytes(demo));
    expect(wb.SheetNames).toEqual(["EXECUTIVE TRACKER", "Journal", "Actions", "Reviews"]);
    const p = buildPreview(wb, { sheets: ["EXECUTIVE TRACKER"], asOf: "2026-11-17", mode: "replace", existing: { items: [], refs: demo.refs } });
    const rows = importableRows(p);
    expect(rows).toHaveLength(demo.items.length);
    for (const r of rows) {
      const src = demo.items.find((i) => i.ref === r.item.ref)!;
      expect(r.item).toMatchObject({
        title: src.title, shortTitle: src.shortTitle, domain: src.domain, type: src.type, stage: src.stage, status: src.status,
        priority: src.priority, attention: src.attention, impactNature: src.impactNature, leadTeam: src.leadTeam, involvedTeams: src.involvedTeams,
        clients: src.clients, segments: src.segments, executiveSummary: src.executiveSummary, crRefs: src.crRefs,
      });
      expect(r.item.product).toBe(src.product);
      expect(r.item.targetDate).toBe(src.targetDate);
      expect(r.item.suggested).toBeUndefined();
    }
  });
});
