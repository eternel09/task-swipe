import { emptyDataSet, type DataSet } from "../domain/types";
import type { Repository } from "./repository";

/** In-memory implementation: used by tests, and as a reference for a future API-backed repository. */
export class MemoryRepository implements Repository {
  private d: DataSet;
  constructor(seed?: DataSet) {
    this.d = structuredClone(seed ?? emptyDataSet());
  }
  private upsert<T extends { id: string }>(list: T[], rows: T[]) {
    for (const r of rows) {
      const i = list.findIndex((x) => x.id === r.id);
      if (i >= 0) list[i] = structuredClone(r);
      else list.push(structuredClone(r));
    }
  }
  async loadAll() {
    return structuredClone(this.d);
  }
  async replaceAll(data: DataSet) {
    this.d = structuredClone(data);
  }
  async putItems(items: DataSet["items"]) {
    this.upsert(this.d.items, items);
  }
  async deleteItems(ids: string[]) {
    const s = new Set(ids);
    this.d.items = this.d.items.filter((i) => !s.has(i.id));
    this.d.journal = this.d.journal.filter((j) => !s.has(j.itemId));
    this.d.actions = this.d.actions.filter((a) => !s.has(a.itemId));
  }
  async addJournal(entries: DataSet["journal"]) {
    this.upsert(this.d.journal, entries);
  }
  async putActions(actions: DataSet["actions"]) {
    this.upsert(this.d.actions, actions);
  }
  async deleteActions(ids: string[]) {
    this.d.actions = this.d.actions.filter((a) => !ids.includes(a.id));
  }
  async putCustomers(customers: DataSet["customers"]) {
    this.upsert(this.d.customers, customers);
  }
  async deleteCustomers(ids: string[]) {
    this.d.customers = this.d.customers.filter((c) => !ids.includes(c.id));
  }
  async putContracts(contracts: DataSet["contracts"]) {
    this.upsert(this.d.contracts, contracts);
  }
  async deleteContracts(ids: string[]) {
    this.d.contracts = this.d.contracts.filter((c) => !ids.includes(c.id));
  }
  async putReview(review: DataSet["reviews"][number]) {
    this.upsert(this.d.reviews, [review]);
  }
  async deleteReview(id: string) {
    this.d.reviews = this.d.reviews.filter((r) => r.id !== id);
  }
  async saveRefs(refs: DataSet["refs"]) {
    this.d.refs = structuredClone(refs);
  }
  async saveSettings(settings: DataSet["settings"]) {
    this.d.settings = structuredClone(settings);
  }
  async putView(view: DataSet["views"][number]) {
    this.upsert(this.d.views, [view]);
  }
  async deleteView(id: string) {
    this.d.views = this.d.views.filter((v) => v.id !== id);
  }
}
