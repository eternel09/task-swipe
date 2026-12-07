// Customers are the source of customer data. Contracts and items refer to them.
import type { Repository } from "../data/repository";
import { findRef } from "./ops";
import type { Contract, ContractView, Customer, Item } from "./types";
import { cleanText, normKey, nowIso, uid } from "./util";

export const customerIndex = (customers: Customer[]) => new Map(customers.map((c) => [c.id, c]));

/** Attaches the customer's name and province to each contract. Read only: the contract stores neither. */
export function resolveContracts(contracts: Contract[], customers: Customer[]): ContractView[] {
  const byId = customerIndex(customers);
  return contracts.map((c) => {
    const k = byId.get(c.customerId);
    return { ...c, client: k?.name ?? "Unknown customer", province: k?.province ?? "" };
  });
}

export const findCustomer = (customers: Customer[], name: string) => customers.find((c) => normKey(c.name) === normKey(name));

export type CustomerDraft = Pick<Customer, "name" | "province"> & Partial<Pick<Customer, "id" | "segment" | "relationshipManager" | "notes">>;

function tidy(c: Customer): Customer {
  const out: Customer = { ...c, name: cleanText(c.name).replace(/\n/g, " "), province: cleanText(c.province) };
  for (const k of ["segment", "relationshipManager", "notes"] as const) {
    const v = cleanText(out[k]);
    if (v) out[k] = v;
    else delete out[k];
  }
  return out;
}

/** Creates or updates a customer record. Renaming also updates the items that name the customer. */
export async function saveCustomer(repo: Repository, draft: CustomerDraft): Promise<Customer> {
  const { customers, items, refs } = await repo.loadAll();
  const existing = draft.id ? customers.find((c) => c.id === draft.id) : undefined;
  const now = nowIso();
  const customer = tidy({ ...existing, ...draft, id: existing?.id ?? uid(), createdAt: existing?.createdAt ?? now, updatedAt: now } as Customer);
  if (!customer.name) throw new Error("Enter the customer's name.");
  if (!customer.province) throw new Error("Choose the customer's province.");
  const clash = customers.find((c) => c.id !== customer.id && normKey(c.name) === normKey(customer.name));
  if (clash) throw new Error(`"${clash.name}" already exists in the customer list. Open that record instead of creating a duplicate.`);
  await repo.putCustomers([customer]);
  if (existing && existing.name !== customer.name) {
    const touched = items.filter((i) => i.clients.includes(existing.name)).map((i) => ({ ...i, clients: [...new Set(i.clients.map((n) => (n === existing.name ? customer.name : n)))] }));
    if (touched.length) await repo.putItems(touched);
    if (refs.clients.includes(existing.name)) await repo.saveRefs({ ...refs, clients: [...new Set(refs.clients.map((n) => (n === existing.name ? customer.name : n)))] });
  }
  return customer;
}

export function customerUsage(customer: Customer, contracts: Contract[], items: Item[]) {
  return { contracts: contracts.filter((c) => c.customerId === customer.id), items: items.filter((i) => i.clients.includes(customer.name)) };
}

export async function deleteCustomer(repo: Repository, id: string): Promise<void> {
  const { customers, contracts, items } = await repo.loadAll();
  const customer = customers.find((c) => c.id === id);
  if (!customer) return;
  const use = customerUsage(customer, contracts, items);
  if (use.contracts.length) throw new Error(`${customer.name} has ${use.contracts.length} contract${use.contracts.length > 1 ? "s" : ""}. Delete or reassign them first.`);
  if (use.items.length) throw new Error(`${customer.name} is named on ${use.items.length} item${use.items.length > 1 ? "s" : ""}. Remove the customer from them first.`);
  await repo.deleteCustomers([id]);
}

/** Names used on items (or kept in the old client list) that have no customer record yet. */
export function namesWithoutRecord(customers: Customer[], items: Item[], oldList: string[]): string[] {
  const seen = new Set(customers.map((c) => normKey(c.name)));
  const out: string[] = [];
  for (const n of [...items.flatMap((i) => i.clients), ...oldList]) {
    if (n && !seen.has(normKey(n))) {
      seen.add(normKey(n));
      out.push(n);
    }
  }
  return out;
}

type LegacyContract = Contract & { client?: string; province?: string };

/**
 * Contracts used to carry the client name and province themselves. This builds one customer record
 * per client found on such contracts and links the contracts to it.
 */
export function adoptLegacyContracts(input: { customers: Customer[]; contracts: LegacyContract[] }): { customers: Customer[]; contracts: Contract[]; changed: boolean } {
  const customers = [...(input.customers ?? [])];
  let changed = false;
  const now = nowIso();
  const contracts = (input.contracts ?? []).map((raw) => {
    const { client, province, ...rest } = raw;
    if (rest.customerId || !client) {
      if (client !== undefined || province !== undefined) changed = true;
      return rest as Contract;
    }
    changed = true;
    let customer = findCustomer(customers, client);
    if (!customer) {
      customer = { id: uid(), name: cleanText(client).replace(/\n/g, " "), province: cleanText(province), createdAt: rest.createdAt ?? now, updatedAt: now };
      customers.push(customer);
    }
    return { ...rest, customerId: customer.id } as Contract;
  });
  return { customers, contracts, changed };
}

export { findRef };
