import type { DatabaseSync as Db } from "node:sqlite";
import type { Repository } from "../src/data/repository";
import { DEFAULT_REFS, DEFAULT_SETTINGS, type Action, type DataSet, type Item, type JournalEntry, type RefLists, type Review, type SavedView, type Settings } from "../src/domain/types";

// Loaded at runtime: bundlers and test runners do not all know this recent Node built-in yet.
const { DatabaseSync } = process.getBuiltinModule("node:sqlite");

type Doc = { id: string };
const TABLES = ["items", "journal", "actions", "reviews", "views"] as const;
type TableName = (typeof TABLES)[number];

/** Shared storage on the server: one SQLite file, each record kept as a JSON document. */
export class SqliteRepository implements Repository {
  private db: Db;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    for (const t of TABLES) this.db.exec(`CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY, item_id TEXT, doc TEXT NOT NULL)`);
    this.db.exec("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, doc TEXT NOT NULL)");
    this.db.exec("CREATE INDEX IF NOT EXISTS journal_item ON journal(item_id); CREATE INDEX IF NOT EXISTS actions_item ON actions(item_id);");
  }

  close() {
    this.db.close();
  }

  private tx<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  private all<T>(table: TableName): T[] {
    return (this.db.prepare(`SELECT doc FROM ${table}`).all() as { doc: string }[]).map((r) => JSON.parse(r.doc) as T);
  }
  private put(table: TableName, rows: (Doc & { itemId?: string })[]) {
    const st = this.db.prepare(`INSERT INTO ${table} (id, item_id, doc) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET item_id = excluded.item_id, doc = excluded.doc`);
    for (const r of rows) st.run(r.id, r.itemId ?? null, JSON.stringify(r));
  }
  private del(table: TableName, ids: string[], column = "id") {
    const st = this.db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`);
    for (const id of ids) st.run(id);
  }
  private kv<T>(key: string): T | undefined {
    const row = this.db.prepare("SELECT doc FROM kv WHERE key = ?").get(key) as { doc: string } | undefined;
    return row ? (JSON.parse(row.doc) as T) : undefined;
  }
  private setKv(key: string, value: unknown) {
    this.db.prepare("INSERT INTO kv (key, doc) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET doc = excluded.doc").run(key, JSON.stringify(value));
  }

  async loadAll(): Promise<DataSet> {
    return {
      items: this.all<Item>("items"),
      journal: this.all<JournalEntry>("journal"),
      actions: this.all<Action>("actions"),
      reviews: this.all<Review>("reviews"),
      views: this.all<SavedView>("views"),
      refs: { ...structuredClone(DEFAULT_REFS), ...(this.kv<RefLists>("refs") ?? {}) },
      settings: { ...DEFAULT_SETTINGS, ...(this.kv<Settings>("settings") ?? {}) },
    };
  }
  async replaceAll(data: DataSet) {
    this.tx(() => {
      for (const t of TABLES) this.db.exec(`DELETE FROM ${t}`);
      this.db.exec("DELETE FROM kv");
      this.put("items", data.items);
      this.put("journal", data.journal);
      this.put("actions", data.actions);
      this.put("reviews", data.reviews);
      this.put("views", data.views);
      this.setKv("refs", data.refs);
      this.setKv("settings", data.settings);
    });
  }
  async putItems(items: Item[]) {
    this.tx(() => this.put("items", items));
  }
  async deleteItems(ids: string[]) {
    this.tx(() => {
      this.del("items", ids);
      this.del("journal", ids, "item_id");
      this.del("actions", ids, "item_id");
    });
  }
  async addJournal(entries: JournalEntry[]) {
    this.tx(() => this.put("journal", entries));
  }
  async putActions(actions: Action[]) {
    this.tx(() => this.put("actions", actions));
  }
  async deleteActions(ids: string[]) {
    this.tx(() => this.del("actions", ids));
  }
  async putReview(review: Review) {
    this.tx(() => this.put("reviews", [review]));
  }
  async deleteReview(id: string) {
    this.del("reviews", [id]);
  }
  async saveRefs(refs: RefLists) {
    this.setKv("refs", refs);
  }
  async saveSettings(settings: Settings) {
    this.setKv("settings", settings);
  }
  async putView(view: SavedView) {
    this.tx(() => this.put("views", [view]));
  }
  async deleteView(id: string) {
    this.del("views", [id]);
  }
}
