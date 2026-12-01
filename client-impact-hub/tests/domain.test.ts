import { describe, expect, it } from "vitest";
import { alertsFor } from "../src/domain/alerts";
import { buildDemo } from "../src/domain/demo";
import { followUpEmail } from "../src/domain/email";
import { describeChanges } from "../src/domain/journal";
import { deriveStatus, firstStage, STAGES, statusForStage } from "../src/domain/lifecycle";
import { compare, heroSentence, kpis, lanes, matrix, teamKeyMessage, teamLoad, topPriorities, trend } from "../src/domain/metrics";
import { DataSetSchema } from "../src/domain/schema";
import { ITEM_TYPES, type Item } from "../src/domain/types";
import { addDays, makeShortTitle, normKey } from "../src/domain/util";

const base = (over: Partial<Item> = {}): Item => ({
  id: "i1", ref: 1, domain: "Cash Management", title: "T", shortTitle: "T", type: "Problem", stage: "Identified", status: "Open",
  priority: "High", attention: "Decision needed", impactNature: "Productivity", clientScope: "Multiple clients", clients: [], segments: [],
  leadTeam: "IT", involvedTeams: ["IT"], crRefs: [], request: "", executiveSummary: "", createdAt: "2026-11-01T08:00:00.000Z", updatedAt: "2026-11-01T08:00:00.000Z", ...over,
});

describe("lifecycle", () => {
  it("maps stages to the ExCo status", () => {
    for (const t of ITEM_TYPES) {
      expect(statusForStage(t, firstStage(t))).toBe("Open");
      expect(statusForStage(t, "Closed")).toBe("Closed");
      expect(statusForStage(t, STAGES[t][1])).toBe("In progress");
    }
    expect(statusForStage("Client case", "Waiting on client")).toBe("On hold");
    expect(statusForStage("Client case", "Waiting internal")).toBe("On hold");
    expect(statusForStage("Client case", "Resolved")).toBe("In progress");
    expect(statusForStage("Enhancement", "UAT")).toBe("In progress");
    expect(statusForStage("Project", "Delivered")).toBe("In progress");
  });
  it("manual hold overrides the stage, except when closed", () => {
    expect(deriveStatus({ type: "Problem", stage: "Fix in progress", holdReason: "Budget" })).toBe("On hold");
    expect(deriveStatus({ type: "Problem", stage: "Closed", holdReason: "Budget" })).toBe("Closed");
  });
});

describe("alerts", () => {
  const ctx = { journal: [], staleDays: 14, today: "2026-11-10" };
  it("flags missing target date and accountable", () => {
    expect(alertsFor(base(), ctx)).toEqual(expect.arrayContaining(["No target date", "No accountable"]));
  });
  it("flags overdue instead of no target date", () => {
    const a = alertsFor(base({ targetDate: "2026-11-09" }), ctx);
    expect(a).toContain("Overdue");
    expect(a).not.toContain("No target date");
    expect(alertsFor(base({ targetDate: "2026-11-10" }), ctx)).not.toContain("Overdue");
  });
  it("flags stale items from the last journal entry, with a configurable threshold", () => {
    const old = base({ createdAt: "2026-10-01T08:00:00.000Z" });
    expect(alertsFor(old, ctx)).toContain("Stale");
    const fresh = { ...ctx, journal: [{ id: "j", itemId: "i1", date: "2026-11-05", kind: "Update" as const, text: "x" }] };
    expect(alertsFor(old, fresh)).not.toContain("Stale");
    expect(alertsFor(old, { ...fresh, staleDays: 3 })).toContain("Stale");
  });
  it("flags priority and attention inconsistencies", () => {
    expect(alertsFor(base({ priority: "Critical", attention: "Monitoring" }), ctx)).toContain("Critical not escalated");
    expect(alertsFor(base({ priority: "High", attention: "Immediate escalation" }), ctx)).toContain("Priority mismatch");
    expect(alertsFor(base({ priority: "Critical", attention: "Immediate escalation" }), ctx)).not.toContain("Critical not escalated");
    expect(alertsFor(base({ priority: undefined }), ctx)).toContain("To classify");
  });
  it("raises nothing on closed items", () => {
    expect(alertsFor(base({ stage: "Closed", status: "Closed" }), ctx)).toEqual([]);
  });
});

describe("journal", () => {
  it("describes each key field change", () => {
    const a = base();
    const b = base({ priority: "Critical", attention: "Immediate escalation", stage: "Fix in progress", accountable: "Jane", targetDate: "2026-12-01", leadTeam: "Business" });
    expect(describeChanges(a, b)).toEqual([
      "Priority changed from High to Critical",
      "Attention changed from Decision needed to Immediate escalation",
      "Stage changed from Identified to Fix in progress",
      "Owner changed from IT to Business",
      "Accountable set to Jane",
      "Target date set to 1 Dec 2026",
    ]);
    expect(describeChanges(a, { ...a, title: "Other" })).toEqual([]);
    expect(describeChanges(a, { ...a, holdReason: "Waiting budget" })).toEqual(["Put on hold: Waiting budget"]);
  });
});

describe("metrics", () => {
  const demo = buildDemo("2026-11-17");
  it("demo data is valid", () => {
    expect(DataSetSchema.safeParse(demo).success).toBe(true);
    expect(demo.items.length).toBeGreaterThanOrEqual(10);
  });
  it("top priorities contain every open critical and high item", () => {
    const top = topPriorities(demo.items);
    const expected = demo.items.filter((i) => i.status !== "Closed" && (i.priority === "Critical" || i.priority === "High"));
    expect(top.map((i) => i.ref).sort()).toEqual(expected.map((i) => i.ref).sort());
    expect(top[0].priority).toBe("Critical");
    const k = kpis(demo.items);
    expect(top.length).toBe(k.critical + k.high);
  });
  it("counts are consistent across blocks", () => {
    const k = kpis(demo.items);
    const open = demo.items.filter((i) => i.status !== "Closed").length;
    expect(k.open).toBe(open);
    expect(k.critical + k.high + k.medium).toBe(open);
    expect(lanes(demo.items).reduce((n, l) => n + l.items.length, 0)).toBe(open);
    expect(matrix(demo.items).flat().reduce((a, b) => a + b, 0)).toBe(open);
    expect(teamLoad(demo.items).reduce((n, t) => n + t.lead, 0)).toBe(open);
    expect(heroSentence(demo.items)).toMatch(/need immediate escalation/);
    expect(teamKeyMessage(demo.items)!.total).toBe(open);
  });
  it("filters by domain", () => {
    const ci = demo.items.filter((i) => i.domain === "Commerce International");
    expect(kpis(ci).open).toBe(1);
  });
});

describe("review comparison", () => {
  it("classifies new, closed, worsened, improved and unchanged items", () => {
    const prev = [base({ id: "a" }), base({ id: "b" }), base({ id: "c", priority: "Critical" }), base({ id: "d" })];
    const curr = [
      base({ id: "a", priority: "Critical" }),
      base({ id: "b", stage: "Closed", status: "Closed" }),
      base({ id: "c", priority: "High", attention: "Monitoring" }),
      base({ id: "d" }),
      base({ id: "e" }),
    ];
    const c = compare(prev, curr);
    expect(c.worsened.map((i) => i.id)).toEqual(["a"]);
    expect(c.closed.map((i) => i.id)).toEqual(["b"]);
    expect(c.improved.map((i) => i.id)).toEqual(["c"]);
    expect(c.unchanged.map((i) => i.id)).toEqual(["d"]);
    expect(c.added.map((i) => i.id)).toEqual(["e"]);
  });
  it("produces deltas and series between successive reviews", () => {
    const mk = (id: string, asOf: string, snapshot: Item[]) => ({ id, asOf, title: "", managementActions: [], snapshot, createdAt: asOf });
    const r1 = mk("r1", "2026-10-01", [base({ id: "a" }), base({ id: "b", priority: "Critical" })]);
    const r2 = mk("r2", "2026-10-15", [base({ id: "a", targetDate: "2026-12-01" }), base({ id: "b", priority: "Critical", stage: "Closed", status: "Closed" }), base({ id: "c", priority: "Medium" })]);
    const first = trend([r1, r2], [], r1, null);
    expect(first.delta).toBeNull();
    const second = trend([r1, r2], [], r2, null);
    expect(second.previous?.id).toBe("r1");
    expect(second.delta).toMatchObject({ open: 0, critical: -1, high: 0, medium: 1, noTarget: -1, closed: 1 });
    expect(second.series.open).toEqual([2, 2]);
    const live = trend([r1, r2], [base({ id: "a" })], null, null);
    expect(live.previous?.id).toBe("r2");
    expect(live.series.open).toEqual([2, 2, 1]);
    expect(live.delta?.open).toBe(-1);
  });
});

describe("helpers", () => {
  it("builds short titles of at most 32 characters on word boundaries", () => {
    const s = makeShortTitle("Time deposits: auto-renewal and auto-closure control for corporate clients");
    expect(s.length).toBeLessThanOrEqual(32);
    expect(s).toBe("Time deposits");
    expect(makeShortTitle("MT940 availability")).toBe("MT940 availability");
    expect(makeShortTitle("Certified bank statement download from the portal").length).toBeLessThanOrEqual(32);
  });
  it("normalises keys without case, accents or extra spaces", () => {
    expect(normKey("  Qualité   de Service ")).toBe("qualite de service");
  });
  it("adds days across month ends", () => {
    expect(addDays("2026-11-28", 7)).toBe("2026-12-05");
  });
  it("writes a follow-up email with title, action, due date and owner", () => {
    const mail = followUpEmail(base({ title: "MT940 availability", executiveSummary: "Fix the configuration", targetDate: "2026-12-04", accountable: "Jane" }));
    expect(mail).toContain("MT940 availability");
    expect(mail).toContain("Expected action: Fix the configuration");
    expect(mail).toContain("4 December 2026");
    expect(mail).toContain("Owner: IT, Jane");
  });
});
