import { useMemo, useRef, useState } from "react";
import type { WorkBook } from "xlsx";
import { Plus, Search, Trash2, Upload, Users } from "lucide-react";
import { CountUp } from "../charts/charts";
import { isFullyCleared, whereLabel } from "../domain/contracts";
import { deleteCustomer, namesWithoutRecord, saveCustomer } from "../domain/customers";
import { isOpen } from "../domain/lifecycle";
import { byPriority } from "../domain/metrics";
import type { Contract, Customer, Item } from "../domain/types";
import { fmtDate, normKey, plural } from "../domain/util";
import { buildCustomerPreview, commitCustomerImport, hasCustomerSheet } from "../excel/contracts";
import { readWorkbook } from "../excel/importExcel";
import { go } from "../state/router";
import { useHub } from "../state/store";
import { EmptyState, Field, ICON, Modal, Pill, PriorityPill, Select, TONE, type Tone } from "../ui/kit";
import { StepDots } from "./Contracts";

interface Row {
  customer: Customer;
  contracts: Contract[];
  items: Item[];
  open: Item[];
}

function CustomerModal({ row, presetName, onClose }: { row: Row | null; presetName?: string; onClose: () => void }) {
  const hub = useHub();
  const { refs } = hub.data;
  const c = row?.customer;
  const [d, setD] = useState({ name: c?.name ?? presetName ?? "", province: c?.province ?? "", segment: c?.segment ?? "", relationshipManager: c?.relationshipManager ?? "", notes: c?.notes ?? "" });
  const [tried, setTried] = useState(false);
  const errors = { name: !d.name.trim() ? "Enter the customer's name." : "", province: !d.province ? "Choose the province." : "" };
  const used = row ? row.contracts.length + row.items.length : 0;
  const save = async () => {
    setTried(true);
    if (errors.name || errors.province) return;
    const saved = await hub.run((r) => saveCustomer(r, { id: c?.id, ...d }), c ? "Customer record saved" : "Customer record created");
    if (saved) onClose();
  };
  const remove = async () => {
    if (!c) return;
    if (!(await hub.confirm({ title: `Delete ${c.name}?`, body: "The customer record is removed. This cannot be undone, except by restoring a backup.", action: "Delete customer" }))) return;
    const ok = await hub.run(async (r) => { await deleteCustomer(r, c.id); return true; }, "Customer record deleted");
    if (ok) onClose();
  };
  const e = (k: keyof typeof errors) => (tried ? errors[k] || undefined : undefined);
  return (
    <Modal title={c ? c.name : "New customer"} onClose={onClose} width={c ? 760 : 620} footer={<>
      {c && <button className="btn danger mr-auto" disabled={used > 0} title={used ? "This customer has contracts or items: remove them first" : undefined} onClick={remove}><Trash2 {...ICON} />Delete</button>}
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" onClick={save}>{c ? "Save record" : "Create customer"}</button>
    </>}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 max-[640px]:grid-cols-1">
        <Field label="Customer name" error={e("name")} className="col-span-full" hint={c ? "Renaming updates the items that name this customer. Contracts follow automatically." : undefined}>
          <input className={`inp ${e("name") ? "bad" : ""}`} value={d.name} onChange={(ev) => setD({ ...d, name: ev.target.value })} data-autofocus />
        </Field>
        <Field label="Province" error={e("province")} hint="Contracts of this customer show this province.">
          <Select value={d.province} onChange={(v) => setD({ ...d, province: v })} options={refs.provinces} placeholder="Choose" bad={!!e("province")} />
        </Field>
        <Field label="Segment"><Select value={d.segment} onChange={(v) => setD({ ...d, segment: v })} options={refs.segments} placeholder="Not set" /></Field>
        <Field label="Relationship manager" hint={refs.people.length ? undefined : "Add people in Settings, Referentials."}>
          <Select value={d.relationshipManager} onChange={(v) => setD({ ...d, relationshipManager: v })} options={refs.people.map((p) => ({ value: p.name, label: `${p.name}, ${p.team}` }))} placeholder="Not set" />
        </Field>
        <Field label="Notes" className="col-span-full"><textarea className="inp" rows={2} value={d.notes} onChange={(ev) => setD({ ...d, notes: ev.target.value })} /></Field>
      </div>

      {row && c && (
        <div className="mt-6 grid grid-cols-2 gap-5 max-[640px]:grid-cols-1">
          <div>
            <h3 className="h4">Contracts, {row.contracts.length}</h3>
            <div className="flex flex-col gap-2">
              {row.contracts.map((k) => (
                <button key={k.id} className="kcard" style={{ "--c": TONE.brand.c } as React.CSSProperties} onClick={() => { onClose(); go("contracts"); }}>
                  <span className="mb-1 block text-[12px] text-ink-3">N° {k.ref}</span>
                  <span className="flex items-center gap-2"><StepDots contract={k} /><span className="text-[13px] text-ink-2">{whereLabel(k)}</span></span>
                  <span className="mt-1 block text-[12.5px] text-ink-3">{k.status || "No status"}</span>
                </button>
              ))}
              {!row.contracts.length && <p className="text-[14px] text-ink-3">No contract yet. Add one from Contracts.</p>}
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
          <p className="foot col-span-full">Record created {fmtDate(c.createdAt, true)}, last changed {fmtDate(c.updatedAt, true)}.</p>
        </div>
      )}
    </Modal>
  );
}

function CustomerImport({ wb, fileName, onClose }: { wb: WorkBook; fileName: string; onClose: () => void }) {
  const hub = useHub();
  const preview = useMemo(() => buildCustomerPreview(wb, hub.data), [wb, hub.data]);
  const fresh = preview.rows.filter((r) => r.state === "new");
  const missing = fresh.filter((r) => !r.province).length;
  const confirm = async () => {
    const n = await hub.run((r) => commitCustomerImport(r, preview));
    if (n === undefined) return;
    hub.notify(`${plural(n, "customer record")} created from ${fileName}`);
    onClose();
  };
  return (
    <Modal title={`Customers import preview, ${fileName}`} onClose={onClose} width={860} footer={<>
      <span className="mr-auto self-center text-[14px] text-ink-2">{plural(fresh.length, "customer")} will be created, {preview.rows.length - fresh.length} already {preview.rows.length - fresh.length === 1 ? "has" : "have"} a record.</span>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!fresh.length} onClick={confirm}>Create {plural(fresh.length, "customer")}</button>
    </>}>
      <p className="mb-3 text-[13px] text-ink-2">The hub reads the CLIENT and PROVINCE columns, one record per customer. Existing records are never changed by an import.{missing ? ` ${plural(missing, "customer")} ${missing === 1 ? "has" : "have"} no province in the file: complete the record afterwards.` : ""}</p>
      {preview.newProvinces.length > 0 && <p className="mb-3"><Pill tone="brand" plain title={preview.newProvinces.join(", ")}>{preview.newProvinces.length} new provinces: {preview.newProvinces.join(", ")}</Pill></p>}
      <table className="pri">
        <thead><tr><th>Line</th><th>Customer</th><th>Province</th><th>Result</th></tr></thead>
        <tbody>
          {preview.rows.map((r) => (
            <tr key={r.line} className={r.state === "exists" ? "opacity-60" : ""}>
              <td className="num text-ink-3">{r.line}</td>
              <td className="t"><b>{r.name}</b></td>
              <td>{r.province || <span className="warn">Not set</span>}</td>
              <td className="text-[13px]">{r.state === "new" ? <Pill tone="info">New record</Pill> : <><Pill tone="neutral">Already a record</Pill>{r.conflict && <span className="warn mt-1 block !font-normal">The file says {r.conflict}. The record is kept.</span>}</>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

export function Customers() {
  const hub = useHub();
  const { customers, contracts, items, refs } = hub.data;
  const [q, setQ] = useState("");
  const [province, setProvince] = useState("");
  const [only, setOnly] = useState("");
  const [editing, setEditing] = useState<Row | "new" | { preset: string } | null>(null);
  const [imp, setImp] = useState<{ wb: WorkBook; name: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const rows = useMemo<Row[]>(() => customers
    .map((customer) => {
      const its = items.filter((i) => i.clients.includes(customer.name));
      return { customer, contracts: contracts.filter((c) => c.customerId === customer.id).sort((a, b) => a.ref - b.ref), items: its, open: its.filter(isOpen) };
    })
    .sort((a, b) => a.customer.name.localeCompare(b.customer.name, undefined, { sensitivity: "base" })), [customers, contracts, items]);
  const orphans = useMemo(() => namesWithoutRecord(customers, items, refs.clients), [customers, items, refs.clients]);
  const provinces = useMemo(() => [...new Set(customers.map((c) => c.province).filter(Boolean))].sort(), [customers]);

  const stats = { total: rows.length, withContract: rows.filter((r) => r.contracts.length).length, withOpen: rows.filter((r) => r.open.length).length, none: rows.filter((r) => !r.contracts.length).length };
  const shown = rows
    .filter((r) => !province || r.customer.province === province)
    .filter((r) => !only || (only === "contract" ? r.contracts.length : only === "open" ? r.open.length : !r.contracts.length))
    .filter((r) => !q || normKey(`${r.customer.name} ${r.customer.province} ${r.customer.relationshipManager ?? ""} ${r.customer.segment ?? ""}`).includes(normKey(q)));
  const cards: { label: string; tone: Tone; value: number; sub: string; key: string }[] = [
    { label: "Customers", tone: "brand", value: stats.total, sub: `In ${plural(provinces.length, "province")}`, key: "" },
    { label: "With a contract", tone: "info", value: stats.withContract, sub: `${plural(contracts.length, "contract")} in total`, key: "contract" },
    { label: "With open items", tone: "high", value: stats.withOpen, sub: "Named on a client-impact item", key: "open" },
    { label: "No contract yet", tone: "gold", value: stats.none, sub: "Onboarding not started", key: "none" },
  ];

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) return hub.notify(`"${file.name}" is not an Excel file. Use .xlsx, .xlsm or .xls.`, "error");
    try {
      const wb = readWorkbook(await file.arrayBuffer());
      if (!hasCustomerSheet(wb)) return hub.notify(`No customer list was found in "${file.name}". The hub looks for a header row with CLIENT and PROVINCE columns. The contracts sheet can be used as is.`, "error");
      setImp({ wb, name: file.name });
    } catch (e) {
      hub.notify(e instanceof Error ? e.message : "The file could not be read.", "error");
    }
  };
  const actions = (
    <>
      <button className="btn" onClick={() => fileInput.current?.click()}><Upload {...ICON} />Import Excel</button>
      <input ref={fileInput} type="file" accept=".xlsx,.xlsm,.xls" hidden onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ""; }} />
      <button className="btn primary" onClick={() => setEditing("new")}><Plus {...ICON} />New customer</button>
    </>
  );

  return (
    <main className="page">
      <header className="top">
        <div>
          <h1>Customers</h1>
          <p>{rows.length ? `${plural(shown.length, "customer")} shown out of ${rows.length}. Contracts read their customer and province from these records.` : "Customer records are created here. Contracts and items read from them."}</p>
        </div>
        <div className="acts">{actions}</div>
      </header>

      {orphans.length > 0 && (
        <div className="rounded-xl bg-brand-soft px-4 py-3 text-[14px]">
          <b className="font-medium">{plural(orphans.length, "name")} used on items {orphans.length === 1 ? "has" : "have"} no customer record yet.</b> Create a record to manage {orphans.length === 1 ? "it" : "them"} here:
          <span className="mt-2 flex flex-wrap gap-1.5">
            {orphans.slice(0, 12).map((n) => <button key={n} className="chip" onClick={() => setEditing({ preset: n })}><Plus {...ICON} size={13} />{n}</button>)}
            {orphans.length > 12 && <span className="self-center text-[13px] text-ink-2">and {orphans.length - 12} more</span>}
          </span>
        </div>
      )}

      {!rows.length ? (
        <EmptyState icon={<Users {...ICON} />} title="No customer record yet" body="Create your first customer here, or import a sheet with CLIENT and PROVINCE columns. Your contracts sheet works: import it here first, then in Contracts.">
          {actions}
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
                <input className="inp !pl-9" type="search" placeholder="Search customers, provinces, relationship managers" aria-label="Search customers" value={q} onChange={(e) => setQ(e.target.value)} />
              </span>
              <Select className="!w-auto" aria-label="Province" value={province} onChange={setProvince} options={provinces} placeholder="All provinces" />
            </div>
            <div className="scroll-x overflow-x-auto">
              <table className="pri">
                <thead><tr><th>Customer</th><th>Province</th><th>Relationship manager</th><th>Contracts</th><th>Contract status</th><th>Open items</th></tr></thead>
                <tbody>
                  {shown.map((r, n) => (
                    <tr key={r.customer.id} className="click rowin" style={{ animationDelay: `${Math.min(n, 14) * 28}ms` }} tabIndex={0} onClick={() => setEditing(r)} onKeyDown={(e) => e.key === "Enter" && setEditing(r)}>
                      <td className="t"><b>{r.customer.name}</b>{r.customer.segment && <span>{r.customer.segment}</span>}</td>
                      <td>{r.customer.province || <span className="warn">Not set</span>}</td>
                      <td className="text-[13px] text-ink-2">{r.customer.relationshipManager ?? <span className="text-ink-3">Not set</span>}</td>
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
                  {!shown.length && <tr><td colSpan={6} className="py-8 text-center text-ink-3">No customer matches. Clear the search or the filters.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {editing && <CustomerModal row={editing === "new" || "preset" in editing ? null : editing} presetName={editing !== "new" && "preset" in editing ? editing.preset : undefined} onClose={() => setEditing(null)} />}
      {imp && <CustomerImport wb={imp.wb} fileName={imp.name} onClose={() => setImp(null)} />}
    </main>
  );
}
