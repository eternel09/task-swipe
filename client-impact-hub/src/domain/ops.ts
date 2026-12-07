// Business operations. They only talk to the Repository interface.
import type { Repository } from "../data/repository";
import { changeEntries } from "./journal";
import { deriveStatus, firstStage, stageForType } from "./lifecycle";
import { sortReviews, suggestManagementActions } from "./metrics";
import type { Action, Contract, Customer, Item, JournalEntry, JournalKind, Person, RefListKey, RefLists, Review, SuggestedField } from "./types";
import { addDays, cleanText, isoDay, makeShortTitle, normKey, nowIso, uid, uniq } from "./util";

export type ItemDraft = Partial<Omit<Item, "id" | "ref" | "status" | "createdAt" | "updatedAt">> & Pick<Item, "title" | "domain" | "type" | "leadTeam">;

export const nextRef = (items: Pick<Item, "ref">[]): number => items.reduce((m, i) => Math.max(m, i.ref), 0) + 1;

/** Makes an item internally consistent: derived status, lead team among involved teams, tidy text. */
export function normalizeItem(item: Item): Item {
  const out: Item = { ...item };
  out.title = cleanText(out.title);
  out.shortTitle = cleanText(out.shortTitle || makeShortTitle(out.title)).slice(0, 32);
  out.stage = stageForType(out.type, out.stage);
  out.involvedTeams = uniq([out.leadTeam, ...out.involvedTeams].filter(Boolean));
  if (out.clientScope === "Multiple clients") out.clients = [];
  out.crRefs = uniq(out.crRefs.map((c) => c.trim().toUpperCase()).filter(Boolean));
  for (const k of ["product", "region", "accountable", "targetDate", "openedDate", "excoAsk", "holdReason", "priority", "attention", "impactNature"] as const) {
    if (!out[k]) delete out[k];
  }
  if (out.stage === "Closed") delete out.holdReason;
  out.status = deriveStatus(out);
  if (out.status === "Closed") out.closedAt = out.closedAt ?? nowIso();
  else delete out.closedAt;
  if (out.suggested && !out.suggested.length) delete out.suggested;
  return out;
}

export async function createItem(repo: Repository, draft: ItemDraft, opts: { silent?: boolean } = {}): Promise<Item> {
  const { items } = await repo.loadAll();
  const now = nowIso();
  const item = normalizeItem({
    clientScope: "Multiple clients",
    clients: [],
    segments: [],
    involvedTeams: [],
    crRefs: [],
    request: "",
    executiveSummary: "",
    shortTitle: "",
    stage: firstStage(draft.type),
    openedDate: isoDay(),
    ...draft,
    id: uid(),
    ref: nextRef(items),
    status: "Open",
    createdAt: now,
    updatedAt: now,
  });
  await repo.putItems([item]);
  if (!opts.silent) await repo.addJournal([{ id: uid(), itemId: item.id, date: now, author: "System", kind: "Update", text: "Item created" }]);
  return item;
}

/** Updates an item and writes one journal entry per key field that changed. */
export async function updateItem(repo: Repository, id: string, patch: Partial<Item>): Promise<Item> {
  const { items } = await repo.loadAll();
  const before = items.find((i) => i.id === id);
  if (!before) throw new Error("This item no longer exists. Reload the page and try again.");
  if (patch.ref !== undefined && patch.ref !== before.ref && items.some((i) => i.ref === patch.ref)) {
    throw new Error(`Reference #${patch.ref} is already used by another item.`);
  }
  let suggested = patch.suggested ?? before.suggested ?? [];
  if (patch.type !== undefined && patch.type !== before.type) suggested = suggested.filter((s) => s !== "type");
  if ("product" in patch && patch.product !== before.product) suggested = suggested.filter((s) => s !== "product");
  const now = nowIso();
  const after = normalizeItem({ ...before, ...patch, suggested, id: before.id, createdAt: before.createdAt, updatedAt: now });
  await repo.putItems([after]);
  const entries = changeEntries(before, after, now);
  if (entries.length) await repo.addJournal(entries);
  return after;
}

export async function confirmSuggestion(repo: Repository, id: string, field: SuggestedField) {
  const { items } = await repo.loadAll();
  const it = items.find((i) => i.id === id);
  if (!it) return;
  await repo.putItems([normalizeItem({ ...it, suggested: (it.suggested ?? []).filter((s) => s !== field), updatedAt: nowIso() })]);
}

export const setHold = (repo: Repository, id: string, reason: string | null) => updateItem(repo, id, { holdReason: reason?.trim() || undefined });

export async function addJournalEntry(repo: Repository, itemId: string, kind: JournalKind, text: string, date?: string, author?: string): Promise<JournalEntry> {
  const today = isoDay();
  const entry: JournalEntry = { id: uid(), itemId, kind, text: cleanText(text), date: !date || date === today ? nowIso() : date, author };
  await repo.addJournal([entry]);
  return entry;
}

export async function addAction(repo: Repository, a: Pick<Action, "itemId" | "description" | "owner" | "dueDate">): Promise<Action> {
  const action: Action = { id: uid(), status: "Open", ...a, description: cleanText(a.description) };
  if (!action.dueDate) delete action.dueDate;
  await repo.putActions([action]);
  return action;
}

export async function toggleAction(repo: Repository, action: Action) {
  const done = action.status === "Open";
  const next: Action = { ...action, status: done ? "Done" : "Open" };
  if (done) next.doneAt = nowIso();
  else delete next.doneAt;
  await repo.putActions([next]);
}

export async function postponeAction(repo: Repository, action: Action, toDay?: string) {
  const base = action.dueDate && action.dueDate > isoDay() ? action.dueDate : isoDay();
  await repo.putActions([{ ...action, dueDate: toDay ?? addDays(base, 7) }]);
}

// ---------------------------------------------------------------- reviews

export async function startReview(repo: Repository, input: { asOf: string; title: string; presenter?: string }): Promise<Review> {
  const { items, reviews } = await repo.loadAll();
  const last = sortReviews(reviews).at(-1);
  const review: Review = {
    id: uid(),
    asOf: input.asOf,
    title: input.title.trim() || "Client impact review",
    presenter: input.presenter?.trim() || undefined,
    managementActions: last?.managementActions.length ? [...last.managementActions] : suggestManagementActions(items),
    snapshot: structuredClone(items),
    createdAt: nowIso(),
  };
  await repo.putReview(review);
  return review;
}

// ---------------------------------------------------------------- referentials

/** Returns the canonical spelling already in the list, if any (case and accent insensitive). */
export function findRef(list: string[], value: string): string | undefined {
  const k = normKey(value);
  return list.find((v) => normKey(v) === k);
}

/** Adds a value to a referential unless an equivalent spelling exists. Returns the canonical value. */
export async function addRefValue(repo: Repository, key: RefListKey, value: string): Promise<string> {
  const v = cleanText(value).replace(/\n/g, " ");
  if (!v) throw new Error("Enter a value first.");
  const { refs } = await repo.loadAll();
  const existing = findRef(refs[key], v);
  if (existing) return existing;
  await repo.saveRefs({ ...refs, [key]: [...refs[key], v] });
  return v;
}

const ITEM_FIELDS: Record<RefListKey, (i: Item) => string[]> = {
  domains: (i) => [i.domain],
  products: (i) => (i.product ? [i.product] : []),
  teams: (i) => [i.leadTeam, ...i.involvedTeams],
  clients: (i) => i.clients,
  segments: (i) => i.segments,
  regions: (i) => (i.region ? [i.region] : []),
  provinces: () => [],
  contractStatuses: () => [],
};

const CONTRACT_FIELDS: Partial<Record<RefListKey, (c: Contract) => string>> = {
  contractStatuses: (c) => c.status,
};

/** Number of records (items and contracts) that use a referential value. */
export function refUsage(items: Item[], key: RefListKey, value: string, contracts: Contract[] = [], customers: Customer[] = []): number {
  const of = CONTRACT_FIELDS[key];
  const inCustomers = key === "provinces" ? customers.filter((c) => c.province === value).length : key === "segments" ? customers.filter((c) => c.segment === value).length : 0;
  return items.filter((i) => ITEM_FIELDS[key](i).includes(value)).length + (of ? contracts.filter((c) => of(c) === value).length : 0) + inCustomers;
}

const swap = (list: string[], from: string, to: string) => uniq(list.map((v) => (v === from ? to : v)));

function renameInItem(i: Item, key: RefListKey, from: string, to: string): Item {
  switch (key) {
    case "domains":
      return { ...i, domain: i.domain === from ? to : i.domain };
    case "products":
      return { ...i, product: i.product === from ? to : i.product };
    case "teams":
      return { ...i, leadTeam: i.leadTeam === from ? to : i.leadTeam, involvedTeams: swap(i.involvedTeams, from, to) };
    case "clients":
      return { ...i, clients: swap(i.clients, from, to) };
    case "segments":
      return { ...i, segments: swap(i.segments, from, to) };
    case "regions":
      return { ...i, region: i.region === from ? to : i.region };
    default:
      return i;
  }
}

/** Renames a referential value everywhere it is used, so no item keeps the old spelling. */
export async function renameRefValue(repo: Repository, key: RefListKey, from: string, toRaw: string) {
  const to = cleanText(toRaw).replace(/\n/g, " ");
  if (!to) throw new Error("The new name cannot be empty.");
  if (to === from) return;
  const { refs, items, actions, contracts, customers } = await repo.loadAll();
  const clash = refs[key].find((v) => v !== from && normKey(v) === normKey(to));
  if (clash) throw new Error(`"${clash}" already exists in this list. Choose another name, or delete one of the two.`);
  const nextRefs: RefLists = { ...refs, [key]: refs[key].map((v) => (v === from ? to : v)) };
  if (key === "teams") nextRefs.people = refs.people.map((p) => (p.team === from ? { ...p, team: to } : p));
  await repo.saveRefs(nextRefs);
  const touched = items.filter((i) => ITEM_FIELDS[key](i).includes(from)).map((i) => renameInItem(i, key, from, to));
  if (touched.length) await repo.putItems(touched);
  if (key === "contractStatuses") {
    const cs = contracts.filter((c) => c.status === from).map((c) => ({ ...c, status: to }));
    if (cs.length) await repo.putContracts(cs);
  }
  if (key === "provinces" || key === "segments") {
    const field = key === "provinces" ? "province" : "segment";
    const cu = customers.filter((c) => c[field] === from).map((c) => ({ ...c, [field]: to }));
    if (cu.length) await repo.putCustomers(cu);
  }
  if (key === "teams") {
    const acts = actions.filter((a) => a.owner === from).map((a) => ({ ...a, owner: to }));
    if (acts.length) await repo.putActions(acts);
  }
}

export async function removeRefValue(repo: Repository, key: RefListKey, value: string) {
  const { refs, items, contracts, customers } = await repo.loadAll();
  const n = refUsage(items, key, value, contracts, customers);
  if (n) throw new Error(`"${value}" is used by ${n} record${n > 1 ? "s" : ""}. Rename it, or reassign those records first.`);
  await repo.saveRefs({ ...refs, [key]: refs[key].filter((v) => v !== value) });
}

export async function savePerson(repo: Repository, person: Person, previousName?: string) {
  const name = cleanText(person.name).replace(/\n/g, " ");
  if (!name) throw new Error("Enter the person's name.");
  const { refs, items, actions } = await repo.loadAll();
  const clash = refs.people.find((p) => p.name !== previousName && normKey(p.name) === normKey(name));
  if (clash) throw new Error(`"${clash.name}" already exists.`);
  const next = { name, team: person.team };
  const people = previousName ? refs.people.map((p) => (p.name === previousName ? next : p)) : [...refs.people, next];
  await repo.saveRefs({ ...refs, people });
  if (previousName && previousName !== name) {
    const its = items.filter((i) => i.accountable === previousName).map((i) => ({ ...i, accountable: name }));
    if (its.length) await repo.putItems(its);
    const acts = actions.filter((a) => a.owner === previousName).map((a) => ({ ...a, owner: name }));
    if (acts.length) await repo.putActions(acts);
  }
}

export async function removePerson(repo: Repository, name: string) {
  const { refs, items } = await repo.loadAll();
  const n = items.filter((i) => i.accountable === name).length;
  if (n) throw new Error(`${name} is accountable for ${n} item${n > 1 ? "s" : ""}. Reassign them first.`);
  await repo.saveRefs({ ...refs, people: refs.people.filter((p) => p.name !== name) });
}
