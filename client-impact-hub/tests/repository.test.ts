import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { makeBackup, parseBackup } from "../src/data/backup";
import { DexieRepository } from "../src/data/dexieRepository";
import { MemoryRepository } from "../src/data/memoryRepository";
import { SqliteRepository } from "../server/sqliteRepository";
import type { Repository } from "../src/data/repository";
import { buildDemo } from "../src/domain/demo";
import { addAction, addRefValue, createItem, removeRefValue, renameRefValue, setHold, startReview, toggleAction, updateItem } from "../src/domain/ops";

let n = 0;
const repos: [string, () => Repository][] = [
  ["memory", () => new MemoryRepository()],
  ["dexie", () => new DexieRepository(`test-${n++}`)],
  ["sqlite", () => new SqliteRepository(":memory:")],
];

describe.each(repos)("repository contract (%s)", (_name, make) => {
  it("creates items with unique references and a derived status", async () => {
    const repo = make();
    const a = await createItem(repo, { title: "First item with a rather long descriptive title here", domain: "Cash Management", type: "Enhancement", leadTeam: "IT" });
    const b = await createItem(repo, { title: "Second", domain: "Cash Management", type: "Problem", leadTeam: "Business", involvedTeams: ["IT"] });
    expect([a.ref, b.ref]).toEqual([1, 2]);
    expect(a.stage).toBe("Need expressed");
    expect(a.status).toBe("Open");
    expect(a.shortTitle.length).toBeLessThanOrEqual(32);
    expect(b.involvedTeams).toEqual(["Business", "IT"]);
    expect((await repo.loadAll()).items).toHaveLength(2);
  });

  it("journals every key field change and derives status from stage", async () => {
    const repo = make();
    const it0 = await createItem(repo, { title: "Item", domain: "Cash Management", type: "Problem", leadTeam: "IT", priority: "High", attention: "Decision needed" }, { silent: true });
    await updateItem(repo, it0.id, { priority: "Critical" });
    await updateItem(repo, it0.id, { attention: "Immediate escalation", stage: "Fix in progress" });
    await updateItem(repo, it0.id, { accountable: "Jane Doe", targetDate: "2026-12-15" });
    await updateItem(repo, it0.id, { title: "Renamed" });
    let d = await repo.loadAll();
    const texts = d.journal.map((j) => j.text).sort();
    expect(texts).toEqual([
      "Accountable set to Jane Doe",
      "Attention changed from Decision needed to Immediate escalation",
      "Priority changed from High to Critical",
      "Stage changed from Identified to Fix in progress",
      "Target date set to 15 Dec 2026",
    ]);
    expect(d.items[0].status).toBe("In progress");

    await setHold(repo, it0.id, "Waiting for budget");
    d = await repo.loadAll();
    expect(d.items[0].status).toBe("On hold");
    expect(d.journal.some((j) => j.text === "Put on hold: Waiting for budget")).toBe(true);
    await setHold(repo, it0.id, null);
    await updateItem(repo, it0.id, { stage: "Closed" });
    d = await repo.loadAll();
    expect(d.items[0].status).toBe("Closed");
    expect(d.items[0].closedAt).toBeTruthy();
  });

  it("cascades item deletion to journal and actions", async () => {
    const repo = make();
    const a = await createItem(repo, { title: "A", domain: "Cash Management", type: "Problem", leadTeam: "IT" });
    const act = await addAction(repo, { itemId: a.id, description: "Do it", owner: "IT" });
    await toggleAction(repo, act);
    expect((await repo.loadAll()).actions[0].status).toBe("Done");
    await repo.deleteItems([a.id]);
    const d = await repo.loadAll();
    expect([d.items.length, d.journal.length, d.actions.length]).toEqual([0, 0, 0]);
  });

  it("freezes a snapshot when a review starts", async () => {
    const repo = make();
    const a = await createItem(repo, { title: "A", domain: "Cash Management", type: "Problem", leadTeam: "IT", priority: "High", attention: "Monitoring" });
    const r = await startReview(repo, { asOf: "2026-11-03", title: "" });
    await updateItem(repo, a.id, { priority: "Critical" });
    const d = await repo.loadAll();
    expect(r.title).toBe("Client impact review");
    expect(d.reviews[0].snapshot[0].priority).toBe("High");
    expect(d.items[0].priority).toBe("Critical");
    expect(d.reviews[0].managementActions.length).toBeGreaterThan(0);
  });

  it("keeps referentials free of spelling variants and renames everywhere", async () => {
    const repo = make();
    expect(await addRefValue(repo, "teams", "  operations ")).toBe("Operations");
    expect(await addRefValue(repo, "products", "E-receipts")).toBe("E-receipts");
    expect(await addRefValue(repo, "products", "é-RECEIPTS")).toBe("E-receipts");
    const a = await createItem(repo, { title: "A", domain: "Cash Management", type: "Problem", leadTeam: "IT", product: "E-receipts" });
    await expect(removeRefValue(repo, "products", "E-receipts")).rejects.toThrow(/used by 1 item/);
    await renameRefValue(repo, "products", "E-receipts", "Electronic receipts");
    await renameRefValue(repo, "teams", "IT", "Technology");
    const d = await repo.loadAll();
    const item = d.items.find((i) => i.id === a.id)!;
    expect(item.product).toBe("Electronic receipts");
    expect(item.leadTeam).toBe("Technology");
    expect(item.involvedTeams).toEqual(["Technology"]);
    await expect(renameRefValue(repo, "teams", "Business", "operations")).rejects.toThrow(/already exists/);
  });

  it("round-trips a full backup", async () => {
    const repo = make();
    const demo = buildDemo("2026-11-17");
    await repo.replaceAll(demo);
    const text = makeBackup(await repo.loadAll());
    const repo2 = make();
    await repo2.replaceAll(parseBackup(text));
    const d = await repo2.loadAll();
    const sort = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));
    expect(sort(d.items)).toEqual(sort(demo.items));
    expect(sort(d.journal)).toEqual(sort(demo.journal));
    expect(sort(d.actions)).toEqual(sort(demo.actions));
    expect(sort(d.reviews)).toEqual(sort(demo.reviews));
    expect(d.refs).toEqual(demo.refs);
  });
});

describe("backup validation", () => {
  it("rejects files that are not backups, with a readable message", () => {
    expect(() => parseBackup("not json")).toThrow(/not valid JSON/);
    expect(() => parseBackup(JSON.stringify({ hello: 1 }))).toThrow(/not a usable Client Impact Hub backup/);
  });
});
