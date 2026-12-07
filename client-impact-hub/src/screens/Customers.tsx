import { useMemo, useState } from "react";
import { Plus, Search, Trash2, Users } from "lucide-react";
import { CountUp } from "../charts/charts";
import { isFullyCleared, whereLabel } from "../domain/contracts";
import { isOpen } from "../domain/lifecycle";
import { byPriority } from "../domain/metrics";
import { addRefValue, removeRefValue, renameRefValue } from "../domain/ops";
import type { Contract, Item } from "../domain/types";
import { normKey, plural } from "../domain/util";
import { go } from "../state/router";
import { useHub } from "../state/store";
import { EmptyState, Field, ICON, Modal, Pill, PriorityPill, TONE, type Tone } from "../ui/kit";
import { StepDots } from "./Contracts";

interface Row {
  name: string;
  contracts: Contract[];
  items: Item[];
  open: Item[];
  provinces: string[];
}

function CustomerModal({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const hub = useHub();
  const [name, setName] = useState(row?.name ?? "");
  const [error, setError] = useState("");
  const used = row ? row.contracts.length + row.items.length : 0;
  const save = async () => {
    if (!name.trim()) return setError("Enter the customer's name.");
    if (!row) {
      const before = hub.data.refs.clients.length;
      const canon = await hub.run((r) => addRefValue(r, "clients", name));
      if (!canon) return;
      hub.notify(before === (await hub.repo.loadAll()).refs.clients.length ? `"${canon}" already exists. No duplicate was created.` : `Customer "${canon}" added`);
    } else if (name.trim() !== row.name) {
      // A customer found only on records is first added to the list, then renamed everywhere.
      const ok = await hub.run(async (r) => { await addRefValue(r, "clients", row.name); await renameRefValue(r, "clients", row.name, name); return true; }, "Customer renamed everywhere");
      if (!ok) return;
    }
    onClose();
  };
  const remove = async () => {
    if (!row) return;
    const ok = await hub.run(async (r) => { await removeRefValue(r, "clients", row.name); return true; }, `Customer "${row.name}" deleted`);
    if (ok) onClose();
  };
  return (
    <Modal title={row ? row.name : "New customer"} onClose={onClose} width={row ? 720 : 460} footer={<>
      {row && <button className="btn danger mr-auto" disabled={used > 0} title={used ? "Used by contracts or items: reassign them first" : undefined} onClick={remove}><Trash2 {...ICON} />Delete</button>}
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" onClick={save}>{row ? "Save" : "Add customer"}</button>
    </>}>
      <Field label="Customer name" error={error || undefined} hint={row ? "Renaming updates every contract and item of this customer." : "The name used on contracts and items. Spelling variants of an existing customer are not duplicated."}>
        <input className={`inp ${error ? "bad" : ""}`} value={name} onChange={(e) => { setName(e.target.value); setError(""); }} onKeyDown={(e) => e.key === "Enter" && save()} data-autofocus />
      </Field>

      {row && (
        <div className="mt-6 grid grid-cols-2 gap-5 max-[640px]:grid-cols-1">
          <div>
            <h3 className="h4">Contracts, {row.contracts.length}</h3>
            <div className="flex flex-col gap-2">
              {row.contracts.map((c) => (
                <button key={c.id} className="kcard" style={{ "--c": TONE.brand.c } as React.CSSProperties} onClick={() => { onClose(); go("contracts"); }}>
                  <span className="mb-1 flex items-center gap-2 text-[12px] text-ink-3">N° {c.ref}, {c.province || "no province"}</span>
                  <span className="flex items-center gap-2"><StepDots contract={c} /><span className="text-[13px] text-ink-2">{whereLabel(c)}</span></span>
                  <span className="mt-1 block text-[12.5px] text-ink-3">{c.status || "No status"}</span>
                </button>
              ))}
              {!row.contracts.length && <p className="text-[14px] text-ink-3">No contract yet for this customer.</p>}
            </div>
          </div>
          <div>
            <h3 className="h4">Client-impact items, {row.items.length}</h3>
            <div className="flex flex-col gap-2">
              {[...row.items].sort(byPriority).map((i) => (
                <button key={i.id} className="kcard" style={{ "--c": isOpen(i) ? TONE.high.c : "var(--line)" } as React.CSSProperties} onClick={() => { onClose(); hub.openItem(i.id); }}>
                  <span className="mb-1 flex items-center gap-2 text-[12px] text-ink-3">#{i.ref}<PriorityPill p={i.priority} solid={false} /></span>
                  <span className="block">{i.shortTitle}</span>
                  <span className="mt-1 block text-[12.5px] text-ink-3">{i.status}</span>
                </button>
              ))}
              {!row.items.length && <p className="text-[14px] text-ink-3">No item names this customer.</p>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function Customers() {
  const hub = useHub();
  const { contracts, items, refs } = hub.data;
  const [q, setQ] = useState("");
  const [only, setOnly] = useState("");
  const [editing, setEditing] = useState<Row | "new" | null>(null);

  const rows = useMemo<Row[]>(() => {
    const names = new Map<string, string>();
    for (const n of [...refs.clients, ...contracts.map((c) => c.client), ...items.flatMap((i) => i.clients)]) if (n && !names.has(normKey(n))) names.set(normKey(n), n);
    return [...names.values()]
      .map((name) => {
        const cs = contracts.filter((c) => c.client === name).sort((a, b) => a.ref - b.ref);
        const its = items.filter((i) => i.clients.includes(name));
        return { name, contracts: cs, items: its, open: its.filter(isOpen), provinces: [...new Set(cs.map((c) => c.province).filter(Boolean))] };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [refs.clients, contracts, items]);

  const stats = { total: rows.length, withContract: rows.filter((r) => r.contracts.length).length, withOpen: rows.filter((r) => r.open.length).length, none: rows.filter((r) => !r.contracts.length).length };
  const shown = rows
    .filter((r) => !only || (only === "contract" ? r.contracts.length : only === "open" ? r.open.length : !r.contracts.length))
    .filter((r) => !q || normKey(`${r.name} ${r.provinces.join(" ")}`).includes(normKey(q)));
  const cards: { label: string; tone: Tone; value: number; sub: string; key: string }[] = [
    { label: "Customers", tone: "brand", value: stats.total, sub: "In the shared customer list", key: "" },
    { label: "With a contract", tone: "info", value: stats.withContract, sub: `${plural(contracts.length, "contract")} in total`, key: "contract" },
    { label: "With open items", tone: "high", value: stats.withOpen, sub: "Named on a client-impact item", key: "open" },
    { label: "No contract yet", tone: "gold", value: stats.none, sub: "Onboarding not started", key: "none" },
  ];
  const add = <button className="btn primary" onClick={() => setEditing("new")}><Plus {...ICON} />New customer</button>;

  return (
    <main className="page">
      <header className="top">
        <div>
          <h1>Customers</h1>
          <p>{rows.length ? `${plural(shown.length, "customer")} shown out of ${rows.length}. Contracts and items pick their customer from this list.` : "The single list of customers used by contracts and items"}</p>
        </div>
        <div className="acts">{add}</div>
      </header>

      {!rows.length ? (
        <EmptyState icon={<Users {...ICON} />} title="No customer yet" body="Add your first customer here. Customers are also created when you import a contracts sheet or a tracker that names them.">
          {add}
          <button className="btn" onClick={() => go("contracts")}>Import contracts</button>
        </EmptyState>
      ) : (
        <>
          <section className="kpis !grid-cols-4 max-[1180px]:!grid-cols-2" aria-label="Customer indicators">
            {cards.map((c, n) => (
              <button key={c.label} className={`card kpi rise text-left${only === c.key && c.key ? " ring-2 ring-brand" : ""}`} style={{ animationDelay: `${n * 70}ms` }} onClick={() => setOnly(only === c.key ? "" : c.key)} aria-pressed={c.key ? only === c.key : undefined} title={c.key ? "Click to filter the list" : undefined}>
                <div className="k"><i style={{ "--c": TONE[c.tone].c } as React.CSSProperties} />{c.label}</div>
                <div className="v num"><CountUp to={c.value} play={rows.length} /></div>
                <div className="d">{c.sub}</div>
              </button>
            ))}
          </section>

          <section className="card">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="relative min-w-[220px] flex-1">
                <Search {...ICON} size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                <input className="inp !pl-9" type="search" placeholder="Search customers or provinces" aria-label="Search customers" value={q} onChange={(e) => setQ(e.target.value)} />
              </span>
            </div>
            <div className="scroll-x overflow-x-auto">
              <table className="pri">
                <thead><tr><th>Customer</th><th>Province</th><th>Contracts</th><th>Contract status</th><th>Open items</th></tr></thead>
                <tbody>
                  {shown.map((r, n) => (
                    <tr key={r.name} className="click rowin" style={{ animationDelay: `${Math.min(n, 14) * 28}ms` }} tabIndex={0} onClick={() => setEditing(r)} onKeyDown={(e) => e.key === "Enter" && setEditing(r)}>
                      <td className="t"><b>{r.name}</b></td>
                      <td>{r.provinces.join(", ") || <span className="text-ink-3">None</span>}</td>
                      <td>
                        {r.contracts.length ? (
                          <span className="flex flex-col gap-1.5">
                            {r.contracts.map((c) => <span key={c.id} className="flex items-center gap-2 whitespace-nowrap"><StepDots contract={c} /><span className="text-[12.5px] text-ink-3">N° {c.ref}{isFullyCleared(c) ? ", all steps cleared" : ""}</span></span>)}
                          </span>
                        ) : <span className="warn !font-normal">No contract yet</span>}
                      </td>
                      <td className="text-[13px] text-ink-2">{[...new Set(r.contracts.map((c) => c.status).filter(Boolean))].join(", ") || <span className="text-ink-3">None</span>}</td>
                      <td>{r.open.length ? <span className="flex items-center gap-2"><Pill tone="high" plain>{plural(r.open.length, "open item")}</Pill><PriorityPill p={[...r.open].sort(byPriority)[0].priority} solid={false} /></span> : <span className="text-ink-3">None</span>}</td>
                    </tr>
                  ))}
                  {!shown.length && <tr><td colSpan={5} className="py-8 text-center text-ink-3">No customer matches. Clear the search or the filter.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {editing && <CustomerModal row={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </main>
  );
}
