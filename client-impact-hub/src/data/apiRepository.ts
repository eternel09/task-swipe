import type { DataSet } from "../domain/types";
import type { Repository } from "./repository";

export class UnauthorizedError extends Error {}

/** Repository backed by the shared server (same contract as the local IndexedDB store). */
export class ApiRepository implements Repository {
  constructor(private onUnauthorized: () => void) {}

  private async call<T>(method: string, ...args: unknown[]): Promise<T> {
    let res: Response;
    try {
      res = await fetch("api/rpc", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ method, args }) });
    } catch {
      throw new Error("The server cannot be reached. Check your connection and try again: nothing was saved.");
    }
    if (res.status === 401) {
      this.onUnauthorized();
      throw new UnauthorizedError("Your session has expired. Sign in again: the last change was not saved.");
    }
    const body = (await res.json().catch(() => null)) as { result?: T; error?: string } | null;
    if (!res.ok) throw new Error(body?.error ?? `The server answered with an error (${res.status}). Nothing was saved.`);
    return body?.result as T;
  }

  loadAll = () => this.call<DataSet>("loadAll");
  replaceAll: Repository["replaceAll"] = (d) => this.call("replaceAll", d);
  putItems: Repository["putItems"] = (x) => this.call("putItems", x);
  deleteItems: Repository["deleteItems"] = (x) => this.call("deleteItems", x);
  addJournal: Repository["addJournal"] = (x) => this.call("addJournal", x);
  putActions: Repository["putActions"] = (x) => this.call("putActions", x);
  deleteActions: Repository["deleteActions"] = (x) => this.call("deleteActions", x);
  putReview: Repository["putReview"] = (x) => this.call("putReview", x);
  deleteReview: Repository["deleteReview"] = (x) => this.call("deleteReview", x);
  saveRefs: Repository["saveRefs"] = (x) => this.call("saveRefs", x);
  saveSettings: Repository["saveSettings"] = (x) => this.call("saveSettings", x);
  putView: Repository["putView"] = (x) => this.call("putView", x);
  deleteView: Repository["deleteView"] = (x) => this.call("deleteView", x);
}

/** True when the page is served by the Client Impact Hub server (and not opened as a local file). */
export async function detectServer(): Promise<boolean> {
  if (!location.protocol.startsWith("http")) return false;
  try {
    const res = await fetch("api/health", { credentials: "same-origin" });
    return res.ok && ((await res.json()) as { app?: string }).app === "client-impact-hub";
  } catch {
    return false;
  }
}

export async function isSignedIn(): Promise<boolean> {
  try {
    const res = await fetch("api/session", { credentials: "same-origin" });
    return res.ok && ((await res.json()) as { authenticated?: boolean }).authenticated === true;
  } catch {
    return false;
  }
}

/** Returns an error message, or null when the password was accepted. */
export async function signIn(password: string): Promise<string | null> {
  try {
    const res = await fetch("api/login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
    if (res.ok) return null;
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return res.status === 401 ? "Wrong password. Check it and try again." : body?.error ?? "Sign-in failed. Try again.";
  } catch {
    return "The server cannot be reached. Check your connection and try again.";
  }
}

export async function signOut(): Promise<void> {
  await fetch("api/logout", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined);
}
