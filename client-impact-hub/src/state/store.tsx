import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Repository } from "../data/repository";
import { alertIndex, type AlertKind } from "../domain/alerts";
import { emptyDataSet, type DataSet, type Item, type Review } from "../domain/types";
import { isoDay } from "../domain/util";

export interface Toast {
  id: number;
  kind: "ok" | "error";
  text: string;
}

export interface ConfirmRequest {
  title: string;
  body: string;
  action: string;
  danger?: boolean;
}

interface Hub {
  repo: Repository;
  /** True when data lives on the shared server, false when it stays in this browser. */
  shared: boolean;
  signOut?: () => void;
  /** Signed-in user (server mode): their name signs the journal entries they write. */
  user?: { name: string; email: string };
  ready: boolean;
  data: DataSet;
  /** Runs an operation against the repository, reloads the data and reports failures as a toast. */
  run: <T>(fn: (repo: Repository) => Promise<T>, okMessage?: string) => Promise<T | undefined>;
  notify: (text: string, kind?: Toast["kind"]) => void;
  toasts: Toast[];
  confirm: (req: ConfirmRequest) => Promise<boolean>;
  confirmReq: ConfirmRequest | null;
  answerConfirm: (ok: boolean) => void;

  today: string;
  /** Review being consulted (read only), or null for live data. */
  viewed: Review | null;
  setViewedId: (id: string | null) => void;
  /** Items of the current view: the frozen snapshot, or live items. */
  items: Item[];
  readOnly: boolean;
  alerts: Map<string, AlertKind[]>;
  domain: string | null;
  setDomain: (d: string | null) => void;
  domains: string[];

  openItemId: string | null;
  openItem: (id: string | null) => void;
  presenting: boolean;
  setPresenting: (on: boolean) => void;
}

const Ctx = createContext<Hub | null>(null);

export function HubProvider({ repo, shared = false, user, onSignOut, children }: { repo: Repository; shared?: boolean; user?: { name: string; email: string }; onSignOut?: () => void; children: ReactNode }) {
  const [data, setData] = useState<DataSet>(emptyDataSet);
  const [ready, setReady] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [viewedId, setViewedId] = useState<string | null>(null);
  const [domain, setDomain] = useState<string | null>(null);
  const [openItemId, openItem] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const confirmResolve = useRef<((ok: boolean) => void) | null>(null);
  const toastId = useRef(0);

  const notify = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 9000 : 3200);
  }, []);

  const refresh = useCallback(async () => {
    setData(await repo.loadAll());
  }, [repo]);

  useEffect(() => {
    refresh()
      .catch((e) => notify(shared ? (e instanceof Error ? e.message : "The data could not be loaded from the server. Reload the page.") : "The local database could not be opened. Check that the browser allows local storage for this file (private browsing blocks it), then reload.", "error"))
      .finally(() => setReady(true));
  }, [refresh, notify, shared]);

  // Shared mode: pick up colleagues' changes when the window regains focus, and every 20 seconds.
  useEffect(() => {
    if (!shared) return;
    const pull = () => { if (document.visibilityState === "visible") refresh().catch(() => undefined); };
    const id = setInterval(pull, 20_000);
    addEventListener("focus", pull);
    return () => { clearInterval(id); removeEventListener("focus", pull); };
  }, [shared, refresh]);

  const run = useCallback<Hub["run"]>(
    async (fn, okMessage) => {
      try {
        const res = await fn(repo);
        await refresh();
        if (okMessage) notify(okMessage);
        return res;
      } catch (e) {
        notify(e instanceof Error ? e.message : "Something went wrong and nothing was saved. Try again.", "error");
        return undefined;
      }
    },
    [repo, refresh, notify],
  );

  const confirm = useCallback((req: ConfirmRequest) => {
    setConfirmReq(req);
    return new Promise<boolean>((resolve) => {
      confirmResolve.current = resolve;
    });
  }, []);
  const answerConfirm = useCallback((ok: boolean) => {
    confirmResolve.current?.(ok);
    confirmResolve.current = null;
    setConfirmReq(null);
  }, []);

  const viewed = useMemo(() => data.reviews.find((r) => r.id === viewedId) ?? null, [data.reviews, viewedId]);
  const items = viewed ? viewed.snapshot : data.items;
  const today = viewed ? viewed.asOf.slice(0, 10) : isoDay();
  const alerts = useMemo(() => alertIndex(items, { journal: data.journal.filter((j) => !viewed || j.date.slice(0, 10) <= today), staleDays: data.settings.staleDays, today }), [items, data.journal, data.settings.staleDays, today, viewed]);
  const domains = useMemo(() => {
    const used = new Set(items.map((i) => i.domain));
    return [...data.refs.domains.filter((d) => used.has(d)), ...[...used].filter((d) => !data.refs.domains.includes(d))];
  }, [items, data.refs.domains]);
  const activeDomain = domain && domains.includes(domain) ? domain : null;

  const value: Hub = {
    repo, shared, signOut: onSignOut, user, ready, data, run, notify, toasts, confirm, confirmReq, answerConfirm,
    today, viewed, setViewedId, items, readOnly: !!viewed, alerts,
    domain: activeDomain, setDomain, domains,
    openItemId, openItem, presenting, setPresenting,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHub(): Hub {
  const h = useContext(Ctx);
  if (!h) throw new Error("useHub must be used inside HubProvider");
  return h;
}
