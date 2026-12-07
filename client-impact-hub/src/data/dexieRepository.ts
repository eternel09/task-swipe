import Dexie, { type Table } from "dexie";
import { DEFAULT_REFS, DEFAULT_SETTINGS, type Action, type Contract, type DataSet, type Item, type JournalEntry, type RefLists, type Review, type SavedView, type Settings } from "../domain/types";
import type { Repository } from "./repository";

interface KV {
  key: string;
  value: unknown;
}

class HubDb extends Dexie {
  items!: Table<Item, string>;
  journal!: Table<JournalEntry, string>;
  actions!: Table<Action, string>;
  reviews!: Table<Review, string>;
  contracts!: Table<Contract, string>;
  views!: Table<SavedView, string>;
  kv!: Table<KV, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      items: "id, ref, domain, status",
      journal: "id, itemId, date",
      actions: "id, itemId, status",
      reviews: "id, asOf",
      views: "id",
      kv: "key",
    });
    this.version(2).stores({ contracts: "id, ref, province, status" });
  }
}

/** Local, offline storage in the browser (IndexedDB through Dexie). */
export class DexieRepository implements Repository {
  private db: HubDb;
  constructor(name = "client-impact-hub") {
    this.db = new HubDb(name);
  }

  async loadAll(): Promise<DataSet> {
    const { db } = this;
    const [items, journal, actions, reviews, views, refs, settings, contracts] = await Promise.all([
      db.items.toArray(),
      db.journal.toArray(),
      db.actions.toArray(),
      db.reviews.toArray(),
      db.views.toArray(),
      db.kv.get("refs"),
      db.kv.get("settings"),
      db.contracts.toArray(),
    ]);
    return {
      items,
      journal,
      actions,
      reviews,
      contracts,
      views,
      refs: { ...structuredClone(DEFAULT_REFS), ...((refs?.value as RefLists | undefined) ?? {}) },
      settings: { ...DEFAULT_SETTINGS, ...((settings?.value as Settings | undefined) ?? {}) },
    };
  }

  async replaceAll(data: DataSet) {
    const { db } = this;
    await db.transaction("rw", [db.items, db.journal, db.actions, db.reviews, db.views, db.kv, db.contracts], async () => {
      await Promise.all([db.items.clear(), db.journal.clear(), db.actions.clear(), db.reviews.clear(), db.views.clear(), db.kv.clear(), db.contracts.clear()]);
      await db.contracts.bulkPut(data.contracts ?? []);
      await db.items.bulkPut(data.items);
      await db.journal.bulkPut(data.journal);
      await db.actions.bulkPut(data.actions);
      await db.reviews.bulkPut(data.reviews);
      await db.views.bulkPut(data.views);
      await db.kv.bulkPut([
        { key: "refs", value: data.refs },
        { key: "settings", value: data.settings },
      ]);
    });
  }

  async putItems(items: Item[]) {
    await this.db.items.bulkPut(items);
  }
  async deleteItems(ids: string[]) {
    const { db } = this;
    await db.transaction("rw", [db.items, db.journal, db.actions], async () => {
      await db.items.bulkDelete(ids);
      await db.journal.where("itemId").anyOf(ids).delete();
      await db.actions.where("itemId").anyOf(ids).delete();
    });
  }
  async addJournal(entries: JournalEntry[]) {
    await this.db.journal.bulkPut(entries);
  }
  async putActions(actions: Action[]) {
    await this.db.actions.bulkPut(actions);
  }
  async deleteActions(ids: string[]) {
    await this.db.actions.bulkDelete(ids);
  }
  async putContracts(contracts: Contract[]) {
    await this.db.contracts.bulkPut(contracts);
  }
  async deleteContracts(ids: string[]) {
    await this.db.contracts.bulkDelete(ids);
  }
  async putReview(review: Review) {
    await this.db.reviews.put(review);
  }
  async deleteReview(id: string) {
    await this.db.reviews.delete(id);
  }
  async saveRefs(refs: RefLists) {
    await this.db.kv.put({ key: "refs", value: refs });
  }
  async saveSettings(settings: Settings) {
    await this.db.kv.put({ key: "settings", value: settings });
  }
  async putView(view: SavedView) {
    await this.db.views.put(view);
  }
  async deleteView(id: string) {
    await this.db.views.delete(id);
  }
}
