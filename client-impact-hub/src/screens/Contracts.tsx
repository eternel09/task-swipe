import { useEffect, useMemo, useRef, useState } from "react";
import type { WorkBook } from "xlsx";
import { Download, FileSignature, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { CountUp } from "../charts/charts";
import { clearedCount, contractStats, emptySteps, isBlocked, isFullyCleared, saveContract, stepList, whereLabel } from "../domain/contracts";
import { resolveContracts } from "../domain/customers";
import { CONTRACT_STEPS, STEP_STATES, type Contract, type ContractStep, type ContractStepKey, type ContractView, type StepState } from "../domain/types";
import { fmtDate, isoDay, normKey, plural } from "../domain/util";
import { buildContractPreview, commitContractImport, contractWorkbookBytes, hasContractSheet, stepSummary } from "../excel/contracts";
import { readWorkbook } from "../excel/importExcel";
import { useHub } from "../state/store";
import { go } from "../state/router";
import { downloadFile, EmptyState, Field, ICON, Modal, Pill, reducedMotion, Select, TONE, type Tone } from "../ui/kit";

/** Cleared reads as settled (teal), in progress asks for attention (gold), rejected is red, pending stays neutral. */
export const STEP_TONE: Record<StepState, Tone> = { Cleared: "info", "In progress": "gold", Rejected: "crit", Pending: "neutral" };
const stepColor = (s: StepState) => (s === "Pending" ? "var(--line)" : TONE[STEP_TONE[s]].c);

export function StepDots({ contract, large }: { contract: Contract; large?: boolean }) {
  const steps = stepList(contract);
  return (
    <span className={`cdots${large ? " lg" : ""}`} role="img" aria-label={steps.map((s) => `${s.label}: ${s.step.state}`).join(", ")}>
      {steps.map((s) => (
        <i key={s.key} style={{ background: stepColor(s.step.state) }} title={`${s.label}: ${stepSummary(s.step)}`} />
      ))}
    </span>
  );
}

function Pipeline({ stats, play }: { stats: ReturnType<typeof contractStats>; play: unknown }) {
  const [full, setFull] = useState(reducedMotion());
  useEffect(() => {
    if (reducedMotion()) return;
    setFull(false);
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setFull(true)));
    return () => cancelAnimationFrame(id);
  }, [play]);
  const total = Math.max(1, stats.total);
  return (
    <div className="pipe">
      {stats.byStep.map((s, n) => (
        <div className="pipe-row" key={s.key}>
          <div className="pipe-h"><span className="num pipe-n">{n + 1}</span>{s.label}<span className="num ml-auto text-ink-3">{s.counts.Cleared} of {stats.total} cleared</span></div>
          <div className="pipe-bar" role="img" aria-label={`${s.label}: ${STEP_STATES.map((st) => `${s.counts[st]} ${st.toLowerCase()}`).join(", ")}`}>
            {(["Cleared", "In progress", "Rejected", "Pending"] as StepState[]).map((st) =>
              s.counts[st] ? (
                <span key={st} className="num" title={`${st}: ${s.counts[st]}`} style={{ width: `${full ? (100 * s.counts[st]) / total : 0}%`, background: st === "Pending" ? "var(--surface-2)" : TONE[STEP_TONE[st]].c, color: st === "Pending" ? "var(--ink-3)" : "var(--surface)", transitionDelay: `${n * 80}ms` }}>
                  {s.counts[st]}
                </span>
              ) : null,
            )}
          </div>
        </div>
      ))}
      <div className="legend">
        {(["Cleared", "In progress", "Rejected", "Pending"] as StepState[]).map((st) => (
          <span key={st}><i style={{ background: st === "Pending" ? "var(--line)" : TONE[STEP_TONE[st]].c }} />{st}</span>
        ))}
      </div>
    </div>
  );
}

interface Draft { id?: string; customerId: string; status: string; steps: Record<ContractStepKey, ContractStep>; notes: string }

function ContractEditor({ contract, onClose }: { contract: ContractView | null; onClose: () => void }) {
  const hub = useHub();
  const { refs, customers } = hub.data;
  const [d, setD] = useState<Draft>(() => contract
    ? { id: contract.id, customerId: contract.customerId, status: contract.status, steps: structuredClone(contract.steps), notes: contract.notes ?? "" }
    : { customerId: "", status: refs.contractStatuses[0] ?? "", steps: emptySteps(), notes: "" });
  const customer = customers.find((c) => c.id === d.customerId);
  const [tried, setTried] = useState(false);
  const setStep = (key: ContractStepKey, patch: Partial<ContractStep>) => setD((x) => ({ ...x, steps: { ...x.steps, [key]: { ...x.steps[key], ...patch } } }));
  const errors = { client: !d.customerId ? "Choose the customer." : "" };
  const save = async () => {
    setTried(true);
    if (errors.client) return;
    const saved = await hub.run((r) => saveContract(r, { ...d, notes: d.notes || undefined }), contract ? "Contract saved" : "Contract created");
    if (saved) onClose();
  };
  const remove = async () => {
    if (!contract) return;
    if (!(await hub.confirm({ title: `Delete contract ${contract.ref}?`, body: `The contract with ${contract.client} is removed. The customer record is kept. This cannot be undone, except by restoring a backup.`, action: "Delete contract" }))) return;
    await hub.run((r) => r.deleteContracts([contract.id]), "Contract deleted");
    onClose();
  };
  return (
    <Modal title={contract ? `Contract ${contract.ref}, ${contract.client}` : "New contract"} onClose={onClose} width={760} footer={<>
      {contract && <button className="btn danger mr-auto" onClick={remove}><Trash2 {...ICON} />Delete</button>}
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" onClick={save}>{contract ? "Save changes" : "Create contract"}</button>
    </>}>
      <div className="grid grid-cols-3 gap-x-4 gap-y-3.5 max-[640px]:grid-cols-1">
        <Field label="Customer" error={tried ? errors.client || undefined : undefined} hint={customers.length ? undefined : "No customer yet."}>
          <Select value={d.customerId} onChange={(v) => setD({ ...d, customerId: v })} options={[...customers].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ value: c.id, label: c.name }))} placeholder="Choose" bad={tried && !!errors.client} />
        </Field>
        <div>
          <span className="lbl">Province, from the customer record</span>
          <div className="inp bg-surface-2 text-ink-2" aria-live="polite">{customer ? customer.province || "Not set on the record" : "Choose a customer"}</div>
        </div>
        <Field label="Contract status"><Select value={d.status} onChange={(v) => setD({ ...d, status: v })} options={refs.contractStatuses} placeholder="Not set" /></Field>
      </div>

      <p className="mt-2 text-[12.5px] text-ink-3">
        Customer data is read from the customer record. To add a customer or change a province, go to{" "}
        <button type="button" className="border-0 bg-transparent p-0 text-brand underline underline-offset-2" onClick={() => { onClose(); go("customers"); }}>Customers</button>.
      </p>

      <h3 className="h4 !mb-2 mt-6">Validation steps</h3>
      <div className="flex flex-col gap-2.5">
        {CONTRACT_STEPS.map((s, n) => {
          const st = d.steps[s.key];
          return (
            <div key={s.key} className="cstep" style={{ "--c": st.state === "Pending" ? "var(--line)" : TONE[STEP_TONE[st.state]].c } as React.CSSProperties}>
              <div className="flex items-center gap-2.5 font-medium"><span className="num cstep-n">{n + 1}</span>{s.label}</div>
              <div className="grid grid-cols-[170px_160px_minmax(0,1fr)] gap-2 max-[640px]:grid-cols-1">
                <Select className="sm" aria-label={`${s.label}, state`} value={st.state} onChange={(v) => setStep(s.key, { state: v as StepState, date: v === "Cleared" && !st.date ? isoDay() : st.date })} options={STEP_STATES} />
                <input className="inp sm" type="date" aria-label={`${s.label}, date`} value={st.date?.slice(0, 10) ?? ""} onChange={(e) => setStep(s.key, { date: e.target.value || undefined })} />
                <input className="inp sm" aria-label={`${s.label}, note`} placeholder="Note" value={st.note ?? ""} onChange={(e) => setStep(s.key, { note: e.target.value })} />
              </div>
            </div>
          );
        })}
      </div>
      <Field label="Notes on the contract" className="mt-4"><textarea className="inp" rows={2} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></Field>
    </Modal>
  );
}

function ContractImport({ wb, fileName, onClose }: { wb: WorkBook; fileName: string; onClose: () => void }) {
  const hub = useHub();
  const [mode, setMode] = useState<"merge" | "replace">(hub.data.contracts.length ? "merge" : "replace");
  const preview = useMemo(() => buildContractPreview(wb, { mode, existing: hub.data }), [wb, mode, hub.data]);
  const ok = preview.rows.filter((r) => !r.skipReason);
  const skipped = preview.rows.length - ok.length;
  const unknown = [...new Set(preview.rows.filter((r) => r.unknownCustomer).map((r) => r.clientText))];
  const toCheck = ok.filter((r) => r.toCheck.length).length;
  const confirm = async () => {
    if (mode === "replace" && hub.data.contracts.length && !(await hub.confirm({ title: `Replace the ${plural(hub.data.contracts.length, "current contract")}?`, body: "Current contracts are deleted and replaced by the file. Items, reviews and settings are not touched.", action: "Replace contracts" }))) return;
    const n = await hub.run((r) => commitContractImport(r, preview));
    if (n === undefined) return;
    hub.notify(`${plural(n, "contract")} imported from ${fileName}`);
    onClose();
  };
  return (
    <Modal title={`Contracts import preview, ${fileName}`} onClose={onClose} width={1180} footer={<>
      <span className="mr-auto self-center text-[14px] text-ink-2">{plural(ok.length, "contract")} will be imported{skipped ? `, ${skipped} skipped` : ""}{toCheck ? `, ${toCheck} with a step to check` : ""}.</span>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!ok.length} onClick={confirm}>{mode === "merge" ? `Merge ${plural(ok.length, "contract")}` : `Replace with ${plural(ok.length, "contract")}`}</button>
    </>}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="seg" role="group" aria-label="Import mode">
          <button aria-pressed={mode === "merge"} onClick={() => setMode("merge")}>Merge</button>
          <button aria-pressed={mode === "replace"} onClick={() => setMode("replace")}>Replace</button>
        </div>
        <span className="text-[13px] text-ink-3">{mode === "merge" ? "Adds new contracts. Lines already in the hub (same N° and client) are skipped." : "Deletes the current contracts, then imports the file."}</span>
        {preview.newStatuses.length > 0 && <span className="ml-auto"><Pill tone="brand" plain title={preview.newStatuses.join(", ")}>{preview.newStatuses.length} new statuses</Pill></span>}
      </div>
      {unknown.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft px-4 py-3 text-[14px]">
          <span className="min-w-0 flex-1"><b className="font-medium">{plural(unknown.length, "customer")} of this file {unknown.length === 1 ? "has" : "have"} no record yet</b>, so {unknown.length === 1 ? "its contract is" : "their contracts are"} skipped: {unknown.slice(0, 6).join(", ")}{unknown.length > 6 ? `, and ${unknown.length - 6} more` : ""}. Contracts read their customer from Customers. Create the records there (this same file can be imported in Customers), then import the contracts again.</span>
          <button className="btn sm" onClick={() => { onClose(); go("customers"); }}>Go to Customers</button>
        </div>
      )}
      <p className="mb-3 text-[13px] text-ink-2">A date in a step cell means cleared on that date. Words such as favorable, OK, en cours or défavorable set the state. Any other wording is kept as a note and the step is marked in progress, to check.</p>
      <div className="overflow-x-auto">
        <table className="pri">
          <thead><tr><th>N°</th><th>Client</th><th>Province</th>{CONTRACT_STEPS.map((s) => <th key={s.key}>{s.label}</th>)}<th>Status</th><th>Changes</th></tr></thead>
          <tbody>
            {preview.rows.map((r, n) => (
              <tr key={n} className={r.skipReason ? "opacity-60" : ""}>
                <td className="num text-ink-3">{r.contract.ref}<span className="block text-[11.5px]">line {r.line}</span></td>
                <td className="t"><b>{r.customer?.name ?? r.clientText}</b>{r.skipReason && <span className="mt-0.5 block font-medium !text-crit">Skipped: {r.skipReason}</span>}</td>
                <td>{r.customer ? r.customer.province || <span className="warn">Not set</span> : <span className="text-ink-3">No record</span>}</td>
                {stepList(r.contract).map((s) => (
                  <td key={s.key} className="text-[13px]">
                    <Pill tone={STEP_TONE[s.step.state]}>{s.step.state}</Pill>
                    {s.step.date && <span className="mt-1 block text-ink-3">{fmtDate(s.step.date, true)}</span>}
                    {s.step.note && <span className={`mt-1 block max-w-[170px] ${r.toCheck.includes(s.label) ? "warn !font-normal" : "text-ink-2"}`}>{r.toCheck.includes(s.label) ? "To check: " : ""}{s.step.note}</span>}
                  </td>
                ))}
                <td>{r.contract.status || <span className="warn">Not set</span>}</td>
                <td className="text-[12.5px]">
                  {r.changes.map((x, i) => <div key={i}><span className="text-ink-3">{x.field}: </span><span className="text-ink-2 line-through decoration-ink-3">{x.before}</span> → <span className="font-medium">{x.after}</span></div>)}
                  {!r.changes.length && <span className="text-ink-3">None</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

export function Contracts() {
  const hub = useHub();
  const { refs, customers } = hub.data;
  const contracts = useMemo(() => resolveContracts(hub.data.contracts, customers), [hub.data.contracts, customers]);
  const [q, setQ] = useState("");
  const [province, setProvince] = useState("");
  const [status, setStatus] = useState("");
  const [where, setWhere] = useState("");
  const [editing, setEditing] = useState<ContractView | "new" | null>(null);
  const [imp, setImp] = useState<{ wb: WorkBook; name: string } | null>(null);
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const provinces = useMemo(() => [...new Set(contracts.map((c) => c.province).filter(Boolean))].sort(), [contracts]);
  const statuses = useMemo(() => [...new Set([...refs.contractStatuses, ...contracts.map((c) => c.status)].filter(Boolean))], [contracts, refs.contractStatuses]);
  const shown = useMemo(() => {
    const k = normKey(q);
    return contracts
      .filter((c) => (!province || c.province === province) && (!status || c.status === status))
      .filter((c) => !where || (where === "cleared" ? isFullyCleared(c) : where === "blocked" ? isBlocked(c) : !isFullyCleared(c) && !isBlocked(c)))
      .filter((c) => !k || normKey(`${c.ref} ${c.client} ${c.province} ${c.status} ${Object.values(c.steps).map((s) => s.note ?? "").join(" ")}`).includes(k))
      .sort((a, b) => a.ref - b.ref);
  }, [contracts, q, province, status, where]);
  const stats = useMemo(() => contractStats(shown), [shown]);
  const play = `${province}|${status}|${where}|${contracts.length}`;
  const maxProv = Math.max(1, ...stats.byProvince.map((p) => p.total));

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) return hub.notify(`"${file.name}" is not an Excel file. Drop the contracts sheet as .xlsx, .xlsm or .xls.`, "error");
    try {
      const wb = readWorkbook(await file.arrayBuffer());
      if (!hasContractSheet(wb)) return hub.notify(`No contracts sheet was found in "${file.name}". The hub looks for a header row with PROVINCE, CLIENT and the step columns (VISITE DE PROSPECTION, AVIS CONFORMITE, AVIS JURIDIQUE). Check the headers and try again.`, "error");
      setImp({ wb, name: file.name });
    } catch (e) {
      hub.notify(e instanceof Error ? e.message : "The file could not be read.", "error");
    }
  };
  const actions = (
    <>
      <button className="btn" onClick={() => fileInput.current?.click()}><Upload {...ICON} />Import Excel</button>
      <input ref={fileInput} type="file" accept=".xlsx,.xlsm,.xls" hidden onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ""; }} />
      <button className="btn" onClick={() => downloadFile(contracts.length ? `contracts-${isoDay()}.xlsx` : "contracts-template.xlsx", contractWorkbookBytes(hub.data.contracts, customers), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}><Download {...ICON} />{contracts.length ? "Export Excel" : "Download template"}</button>
      <button className="btn primary" onClick={() => setEditing("new")}><Plus {...ICON} />New contract</button>
    </>
  );
  const cards: { label: string; tone: Tone; value: number; sub: string; key: string }[] = [
    { label: "Contracts", tone: "brand", value: stats.total, sub: `In ${plural(stats.byProvince.length, "province")}`, key: "" },
    { label: "All steps cleared", tone: "info", value: stats.cleared, sub: `${Math.round((100 * stats.cleared) / Math.max(1, stats.total))}% of contracts`, key: "cleared" },
    { label: "In validation", tone: "gold", value: stats.inFlight, sub: "At least one step still open", key: "flight" },
    { label: "Blocked", tone: "crit", value: stats.blocked, sub: "A step was rejected", key: "blocked" },
  ];

  return (
    <main className="page" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); openFile(e.dataTransfer.files[0]); }}>
      <header className="top">
        <div>
          <h1>Contracts</h1>
          <p>{contracts.length ? `${plural(shown.length, "contract")} shown out of ${contracts.length}, through the four validation steps` : "Client contracts, from the prospecting visit to the legal opinion"}</p>
        </div>
        <div className="acts">{actions}</div>
      </header>

      {over && <div className="rounded-card border-2 border-dashed border-brand bg-brand-soft px-6 py-5 text-center font-medium text-brand">Drop the Excel file to preview the import</div>}

      {!contracts.length ? (
        <EmptyState icon={<FileSignature {...ICON} />} title="No contract yet" body={customers.length ? "Drop your contracts sheet anywhere on this page, or create the first contract by hand. Each contract is attached to a customer record, and you will see a preview before anything is saved." : "Contracts are attached to customer records. Create your customers first, then come back to add or import their contracts."}>
          {!customers.length && <button className="btn primary" onClick={() => go("customers")}>Go to Customers</button>}
          {customers.length > 0 && actions}
        </EmptyState>
      ) : (
        <>
          <section className="kpis !grid-cols-4 max-[1180px]:!grid-cols-2" aria-label="Contract indicators">
            {cards.map((c, n) => (
              <button key={c.label} className={`card kpi rise text-left${where === c.key && c.key ? " ring-2 ring-brand" : ""}`} style={{ animationDelay: `${n * 70}ms` }} onClick={() => setWhere(where === c.key ? "" : c.key)} aria-pressed={c.key ? where === c.key : undefined} title={c.key ? "Click to filter the list" : undefined}>
                <div className="k"><i style={{ "--c": TONE[c.tone].c } as React.CSSProperties} />{c.label}</div>
                <div className="v num" style={c.tone === "crit" && c.value ? { color: "var(--crit)" } : undefined}><CountUp to={c.value} play={play} /></div>
                <div className="d">{c.sub}</div>
              </button>
            ))}
          </section>

          <section className="g2b">
            <div className="card">
              <div className="chead"><h2>Validation pipeline</h2><p className="sub">Where contracts stand at each step</p></div>
              <Pipeline stats={stats} play={play} />
            </div>
            <div className="card">
              <div className="chead"><h2>By province</h2><p className="sub">{stats.byStatus.map((s) => `${s.count} ${s.status.toLowerCase()}`).join(", ")}</p></div>
              <div className="bars" key={play}>
                {stats.byProvince.slice(0, 8).map((p) => (
                  <div className="bar" key={p.province}>
                    <div className="bl">
                      <button className="border-0 bg-transparent p-0 hover:text-brand" onClick={() => setProvince(province === p.province ? "" : p.province)}>{p.province}</button>
                      <span className="num">{plural(p.total, "contract")}, {p.cleared} cleared</span>
                    </div>
                    <div className="track"><div className="inv grow" style={{ width: `${(100 * p.total) / maxProv}%` }} /><div className="lead grow" style={{ width: `${(100 * p.cleared) / maxProv}%` }} /></div>
                  </div>
                ))}
                {stats.byProvince.length > 8 && <p className="foot">and {plural(stats.byProvince.length - 8, "other province")}</p>}
              </div>
              <div className="legend"><span><i className="bg-brand" />All steps cleared</span><span><i className="bg-brand/[.22]" />Contracts</span></div>
            </div>
          </section>

          <section className="card">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="relative min-w-[220px] flex-1">
                <Search {...ICON} size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                <input className="inp !pl-9" type="search" placeholder="Search clients, provinces, notes" aria-label="Search contracts" value={q} onChange={(e) => setQ(e.target.value)} />
              </span>
              <Select className="!w-auto" aria-label="Province" value={province} onChange={setProvince} options={provinces} placeholder="All provinces" />
              <Select className="!w-auto" aria-label="Contract status" value={status} onChange={setStatus} options={statuses} placeholder="All statuses" />
              <Select className="!w-auto" aria-label="Validation" value={where} onChange={setWhere} options={[{ value: "cleared", label: "All steps cleared" }, { value: "flight", label: "In validation" }, { value: "blocked", label: "Blocked" }]} placeholder="Any validation state" />
              {(q || province || status || where) && <button className="btn ghost" onClick={() => { setQ(""); setProvince(""); setStatus(""); setWhere(""); }}><X {...ICON} />Clear</button>}
            </div>
            <div className="scroll-x overflow-x-auto">
              <table className="pri">
                <thead><tr><th>N°</th><th>Client</th><th>Province</th><th>Validation</th>{CONTRACT_STEPS.map((s) => <th key={s.key}>{s.label}</th>)}<th>Status</th></tr></thead>
                <tbody>
                  {shown.map((c, n) => (
                    <tr key={c.id} className="click rowin" style={{ animationDelay: `${Math.min(n, 14) * 28}ms` }} tabIndex={0} onClick={() => setEditing(c)} onKeyDown={(e) => e.key === "Enter" && setEditing(c)}>
                      <td className="num text-ink-3">{c.ref}</td>
                      <td className="t"><b>{c.client}</b><span>{whereLabel(c)}</span></td>
                      <td>{c.province || <span className="warn">Not set</span>}</td>
                      <td><span className="flex items-center gap-2 whitespace-nowrap"><StepDots contract={c} large /><span className="num text-[12.5px] text-ink-3">{clearedCount(c)}/4</span></span></td>
                      {stepList(c).map((s) => (
                        <td key={s.key} className="text-[13px]" title={s.step.note}>
                          <Pill tone={STEP_TONE[s.step.state]}>{s.step.state}</Pill>
                          {s.step.date && <span className="mt-1 block whitespace-nowrap text-ink-3">{fmtDate(s.step.date, true)}</span>}
                        </td>
                      ))}
                      <td><Pill tone="neutral" plain>{c.status || "Not set"}</Pill></td>
                    </tr>
                  ))}
                  {!shown.length && <tr><td colSpan={9} className="py-8 text-center text-ink-3">No contract matches these filters. Clear a filter to see more.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {editing && <ContractEditor contract={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {imp && <ContractImport wb={imp.wb} fileName={imp.name} onClose={() => setImp(null)} />}
    </main>
  );
}
