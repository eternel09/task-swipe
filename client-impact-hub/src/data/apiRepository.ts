import type { DataSet } from "../domain/types";
import type { Repository } from "./repository";

export class UnauthorizedError extends Error {}

export interface SessionUser {
  name: string;
  email: string;
}

const xsrf = (): Record<string, string> => {
  const m = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]+)/);
  return m ? { "X-XSRF-TOKEN": decodeURIComponent(m[1]) } : {};
};

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`api/${path}`, {
    method,
    credentials: "same-origin",
    headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...xsrf() },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

/** Repository backed by the Laravel API and its PostgreSQL database (same contract as the local IndexedDB store). */
export class ApiRepository implements Repository {
  constructor(private onUnauthorized: () => void) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await send(method, path, body);
      // An expired anti-forgery token is renewed by any GET: retry once.
      if (res.status === 419) {
        await send("GET", "session");
        res = await send(method, path, body);
      }
    } catch {
      throw new Error("The server cannot be reached. Check your connection and try again: nothing was saved.");
    }
    if (res.status === 401 || res.status === 419) {
      this.onUnauthorized();
      throw new UnauthorizedError("Your session has expired. Sign in again: the last change was not saved.");
    }
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res.ok) throw new Error(data?.error ?? `The server answered with an error (${res.status}). Nothing was saved.`);
    return data as T;
  }

  loadAll = () => this.call<DataSet>("GET", "data");
  replaceAll: Repository["replaceAll"] = async (d) => void (await this.call("PUT", "data", d));
  putItems: Repository["putItems"] = async (items) => void (items.length && (await this.call("POST", "items", { items })));
  deleteItems: Repository["deleteItems"] = async (ids) => void (await this.call("POST", "items/delete", { ids }));
  addJournal: Repository["addJournal"] = async (journal) => void (journal.length && (await this.call("POST", "journal", { journal })));
  putActions: Repository["putActions"] = async (actions) => void (actions.length && (await this.call("POST", "actions", { actions })));
  deleteActions: Repository["deleteActions"] = async (ids) => void (await this.call("POST", "actions/delete", { ids }));
  putCustomers: Repository["putCustomers"] = async (customers) => void (customers.length && (await this.call("POST", "customers", { customers })));
  deleteCustomers: Repository["deleteCustomers"] = async (ids) => void (await this.call("POST", "customers/delete", { ids }));
  putContracts: Repository["putContracts"] = async (contracts) => void (contracts.length && (await this.call("POST", "contracts", { contracts })));
  deleteContracts: Repository["deleteContracts"] = async (ids) => void (await this.call("POST", "contracts/delete", { ids }));
  putReview: Repository["putReview"] = async (r) => void (await this.call("PUT", `reviews/${encodeURIComponent(r.id)}`, r));
  deleteReview: Repository["deleteReview"] = async (id) => void (await this.call("DELETE", `reviews/${encodeURIComponent(id)}`));
  saveRefs: Repository["saveRefs"] = async (x) => void (await this.call("PUT", "refs", x));
  saveSettings: Repository["saveSettings"] = async (x) => void (await this.call("PUT", "settings", x));
  putView: Repository["putView"] = async (v) => void (await this.call("PUT", `views/${encodeURIComponent(v.id)}`, v));
  deleteView: Repository["deleteView"] = async (id) => void (await this.call("DELETE", `views/${encodeURIComponent(id)}`));
}

/** True when the page is served by the Client Impact Hub server (and not opened as a local file). */
export async function detectServer(): Promise<boolean> {
  if (!location.protocol.startsWith("http")) return false;
  try {
    const res = await send("GET", "health");
    return res.ok && ((await res.json()) as { app?: string }).app === "client-impact-hub";
  } catch {
    return false;
  }
}

export async function currentUser(): Promise<SessionUser | null> {
  try {
    const res = await send("GET", "session");
    const body = (await res.json()) as { authenticated?: boolean; user?: SessionUser | null };
    return res.ok && body.authenticated && body.user ? body.user : null;
  } catch {
    return null;
  }
}

/** Returns the signed-in user, or an error message. */
export async function signIn(email: string, password: string): Promise<SessionUser | string> {
  try {
    let res = await send("POST", "login", { email, password });
    if (res.status === 419) {
      await send("GET", "session");
      res = await send("POST", "login", { email, password });
    }
    const body = (await res.json().catch(() => null)) as { user?: SessionUser; error?: string } | null;
    if (res.ok && body?.user) return body.user;
    return body?.error ?? "Sign-in failed. Try again.";
  } catch {
    return "The server cannot be reached. Check your connection and try again.";
  }
}

export async function signOut(): Promise<void> {
  await send("POST", "logout", {}).catch(() => undefined);
}
