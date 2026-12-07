import type { Action, Contract, Customer, DataSet, Item, JournalEntry, RefLists, Review, SavedView, Settings } from "../domain/types";

/**
 * Data access contract. The UI and the business operations only know this interface,
 * so a server API (V2, multi-user) can replace the local IndexedDB store without touching the screens.
 */
export interface Repository {
  loadAll(): Promise<DataSet>;
  /** Replaces the whole content of the store (restore, "Replace" import). */
  replaceAll(data: DataSet): Promise<void>;

  putItems(items: Item[]): Promise<void>;
  /** Deletes items together with their journal and actions. */
  deleteItems(ids: string[]): Promise<void>;

  addJournal(entries: JournalEntry[]): Promise<void>;
  putActions(actions: Action[]): Promise<void>;
  deleteActions(ids: string[]): Promise<void>;

  putCustomers(customers: Customer[]): Promise<void>;
  deleteCustomers(ids: string[]): Promise<void>;
  putContracts(contracts: Contract[]): Promise<void>;
  deleteContracts(ids: string[]): Promise<void>;

  putReview(review: Review): Promise<void>;
  deleteReview(id: string): Promise<void>;

  saveRefs(refs: RefLists): Promise<void>;
  saveSettings(settings: Settings): Promise<void>;

  putView(view: SavedView): Promise<void>;
  deleteView(id: string): Promise<void>;
}
