import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Columns3, FolderOpen, KanbanSquare, Plus, Rows3, Save, Search, Trash2, X } from "lucide-react";
import { StageTrack } from "../charts/charts";
import { ALERT_HELP, ALERT_KINDS, type AlertKind } from "../domain/alerts";
import { ANY_ALERT, applyFilters, sortItems, type SortKey } from "../domain/filters";
import { STAGES } from "../domain/lifecycle";
import { byPriority, clientsLabel, ownerLabel } from "../domain/metrics";
import { createItem, updateItem } from "../domain/ops";
import { ATTENTIONS, IMPACT_NATURES, ITEM_TYPES, PRIORITIES, STATUSES, type Attention, type ImpactNature, type Item, type ItemType, type PortfolioFilters, type Priority, type SavedView } from "../domain/types";
import { fmtDate, makeShortTitle, plural, uid } from "../domain/util";
import { go } from "../state/router";
import { useHub } from "../state/store";
import { AttentionPill, attTone, EmptyState, Field, ICON, Modal, NotSet, Pill, PriorityPill, Select, StatusPill, toneVars } from "../ui/kit";

type Mode = SavedView["mode"];

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "ref", label: "ID" },
  { key: "title", label: "Issue" },
  { key: "domain", label: "Domain" },
  { key: "type", label: "Type" },
  { key: "stage", label: "Progress" },
  { key: "status", label: "Status" },
  { key: "priority", label: "Priority" },
  { key: "attention", label: "Attention" },
  { key: "owner", label: "Owner" },
  { key: "accountable", label: "Accountable" },
  { key: "targetDate", label: "Target date" },
  { key: "product", label: "Product" },
  { key: "impact", label: "Impact" },
  { key: "alerts", label: "Alerts" },
  { key: "updated", label: "Updated" },
];
const DEFAULT_COLUMNS: SortKey[] = ["ref", "title", "stage", "priority", "attention", "owner", "targetDate", "alerts"];

export function AlertPills({ kinds }: { kinds: AlertKind[] }) {
  if (!kinds.length) return <span className="text-ink-3">None</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {kinds.map((a) => (
        <Pill key={a} tone={a === "Overdue" || a === "Critical not escalated" ? "crit" : "gold"} title={ALERT_HELP[a]} plain>{a}</Pill>
      ))}
    </span>
  );
}

function Card({ item, draggable }: { item: Item; draggable?: boolean }) {
  const hub = useHub();
  const alerts = hub.alerts.get(item.id) ?? [];
  return (
    <button className="kcard" style={toneVars(attTone(item.attention))} draggable={draggable} onDragStart={(e) => e.dataTransfer.setData("text/plain", item.id)} onClick={() => hub.openItem(item.id)}>
      <span className="mb-1 flex items-center gap-2 text-[11.5px] text-ink-3">#{item.ref}<PriorityPill p={item.priority} solid={false} /></span>
      <span className="block">{item.shortTitle}</span>
      <span className="mt-1 block text-[12px] text-ink-3">{item.leadTeam || "No owner"}{item.accountable ? `, ${item.accountable}` : ""}</span>
      {alerts.length > 0 && <span className="warn mt-1 block text-[12px] !font-normal">{alerts.join(", ")}</span>}
    </button>
  );
}

function QuickCreate({ onClose }: { onClose: () => void }) {
  const hub = useHub();
  const { refs } = hub.data;
  const [f, setF] = useState({ title: "", shortTitle: "", shortEdited: false, domain: refs.domains[0] ?? "", type: "Problem" as ItemType, priority: "", attention: "", leadTeam: "", impactNature: "" });
  const [tried, setTried] = useState(false);
  const short = f.shortEdited ? f.shortTitle : makeShortTitle(f.title);
  const errors = {
    title: !f.title.trim() ? "Give the item a title." : "",
    shortTitle: !short.trim() ? "A short title is needed for the tiles." : short.length > 32 ? "32 characters at most." : "",
    domain: !f.domain ? "Choose a domain." : "",
    leadTeam: !f.leadTeam ? "Choose the team that leads the item." : "",
  };
  const submit = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    const item = await hub.run((r) => createItem(r, {
      title: f.title, shortTitle: short, domain: f.domain, type: f.type, leadTeam: f.leadTeam,
      priority: (f.priority || undefined) as Priority | undefined, attention: (f.attention || undefined) as Attention | undefined, impactNature: (f.impactNature || undefined) as ImpactNature | undefined,
    }), "Item created");
    onClose();
    if (item) hub.openItem(item.id);
  };
  const e = (k: keyof typeof errors) => (tried ? errors[k] : "");
  return (
    <Modal title="New item" onClose={onClose} footer={<>
      <button className="btn ghost mr-auto" onClick={() => { onClose(); go("item/new"); }}>Open the full form</button>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" onClick={submit}>Create item</button>
    </>}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 max-[520px]:grid-cols-1">
        <Field label="Title" error={e("title")} className="col-span-full">
          <input className={`inp ${e("title") ? "bad" : ""}`} value={f.title} onChange={(ev) => setF({ ...f, title: ev.target.value })} data-autofocus placeholder="What is the issue or the request?" />
        </Field>
        <Field label={`Short title for tiles (${short.length}/32)`} error={e("shortTitle")} className="col-span-full" hint="Generated from the title. You can change it.">
          <input className={`inp ${e("shortTitle") ? "bad" : ""}`} value={short} maxLength={32} onChange={(ev) => setF({ ...f, shortTitle: ev.target.value, shortEdited: true })} />
        </Field>
        <Field label="Domain" error={e("domain")}><Select value={f.domain} onChange={(v) => setF({ ...f, domain: v })} options={refs.domains} placeholder="Choose" bad={!!e("domain")} /></Field>
        <Field label="Type"><Select value={f.type} onChange={(v) => setF({ ...f, type: v as ItemType })} options={ITEM_TYPES} /></Field>
        <Field label="Priority"><Select value={f.priority} onChange={(v) => setF({ ...f, priority: v })} options={PRIORITIES} placeholder="Not set" /></Field>
        <Field label="Management attention"><Select value={f.attention} onChange={(v) => setF({ ...f, attention: v })} options={ATTENTIONS} placeholder="Not set" /></Field>
        <Field label="Lead team" error={e("leadTeam")}><Select value={f.leadTeam} onChange={(v) => setF({ ...f, leadTeam: v })} options={refs.teams} placeholder="Choose" bad={!!e("leadTeam")} /></Field>
        <Field label="Nature of impact"><Select value={f.impactNature} onChange={(v) => setF({ ...f, impactNature: v })} options={IMPACT_NATURES} placeholder="Not set" /></Field>
      </div>
    </Modal>
  );
}

export function Portfolio() {
  const hub = useHub();
  const { refs, settings, views } = hub.data;
  const [mode, setMode] = useState<Mode>("table");
  const [filters, setFilters] = useState<PortfolioFilters>({ status: "All open" });
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "priority", dir: 1 });
  const [creating, setCreating] = useState(false);
  const [viewId, setViewId] = useState("");
  const [naming, setNaming] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const columns = (settings.portfolioColumns as SortKey[] | undefined)?.filter((c) => COLUMNS.some((x) => x.key === c)) ?? DEFAULT_COLUMNS;
  const set = (patch: PortfolioFilters) => { setFilters((f) => ({ ...f, ...patch })); setViewId(""); };
  const filtered = useMemo(() => applyFilters(hub.items, filters, hub.alerts, hub.data.journal), [hub.items, filters, hub.alerts, hub.data.journal]);
  const rows = useMemo(() => sortItems(filtered, sort.key, sort.dir, hub.alerts), [filtered, sort, hub.alerts]);
  const activeCount = Object.entries(filters).filter(([k, v]) => v && !(k === "status" && v === "All open")).length;
  const clients = useMemo(() => [...new Set([...refs.clients, ...hub.items.flatMap((i) => i.clients)])], [refs.clients, hub.items]);

  const toggleColumn = (key: SortKey) => {
    const next = columns.includes(key) ? columns.filter((c) => c !== key) : COLUMNS.map((c) => c.key).filter((c) => columns.includes(c) || c === key);
    hub.run((r) => r.saveSettings({ ...settings, portfolioColumns: next }));
  };
  const applyView = (id: string) => {
    setViewId(id);
    const v = views.find((x) => x.id === id);
    if (v) { setFilters(v.filters); setMode(v.mode); }
  };
  const saveView = async () => {
    if (!naming?.trim()) return;
    const v: SavedView = { id: uid(), name: naming.trim(), mode, filters };
    await hub.run((r) => r.putView(v), `View "${v.name}" saved`);
    setViewId(v.id);
    setNaming(null);
  };

  const cell = (i: Item, key: SortKey) => {
    switch (key) {
      case "ref": return <span className="num text-ink-3">#{i.ref}</span>;
      case "title": return <div className="t min-w-[220px]"><b>{i.title}</b><span>{clientsLabel(i)}</span></div>;
      case "domain": return i.domain;
      case "type": return <>{i.type}{i.suggested?.includes("type") && <span className="sug">suggested</span>}</>;
      case "stage": return <span className="flex flex-col gap-1 whitespace-nowrap text-[13px]"><StageTrack type={i.type} stage={i.stage} compact />{i.stage}</span>;
      case "status": return <StatusPill s={i.status} />;
      case "priority": return <PriorityPill p={i.priority} />;
      case "attention": return <AttentionPill a={i.attention} short />;
      case "owner": return <span className="text-[13px] text-ink-2">{ownerLabel(i) || <NotSet />}</span>;
      case "accountable": return i.accountable ?? <NotSet />;
      case "targetDate": return i.targetDate ? <span className={`whitespace-nowrap ${(hub.alerts.get(i.id) ?? []).includes("Overdue") ? "font-medium text-crit" : ""}`}>{fmtDate(i.targetDate, true)}</span> : <NotSet />;
      case "product": return <>{i.product ?? <NotSet />}{i.suggested?.includes("product") && <span className="sug">suggested</span>}</>;
      case "impact": return i.impactNature ?? <NotSet />;
      case "alerts": return <AlertPills kinds={hub.alerts.get(i.id) ?? []} />;
      case "updated": return <span className="whitespace-nowrap text-ink-3">{fmtDate(i.updatedAt, true)}</span>;
    }
  };

  const board = (cols: readonly string[], of: (i: Item) => string, droppable: boolean) => (
    <div className="kb">
      {cols.map((c) => {
        const its = filtered.filter((i) => of(i) === c).sort(byPriority);
        return (
          <div key={c} className={`kcol${over === c ? " over" : ""}`}
            onDragOver={droppable ? (e) => { e.preventDefault(); setOver(c); } : undefined}
            onDragLeave={droppable ? () => setOver(null) : undefined}
            onDrop={droppable ? (e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); const it = hub.items.find((x) => x.id === id); if (it && it.stage !== c) hub.run((r) => updateItem(r, id, { stage: c }), `#${it.ref} moved to ${c}`); } : undefined}>
            <div className="flex items-baseline justify-between px-1 text-[13.5px] font-medium">{c}<span className="num text-[12.5px] font-normal text-ink-3">{its.length}</span></div>
            {its.map((i) => <Card key={i.id} item={i} draggable={droppable} />)}
          </div>
        );
      })}
    </div>
  );

  const empty = !hub.items.length;
  return (
    <main className="page">
      <header className="top">
        <div>
          <h1>Portfolio</h1>
          <p>{plural(filtered.length, "item")} shown out of {hub.items.length}{hub.readOnly ? `, as frozen on ${fmtDate(hub.today)}` : ""}</p>
        </div>
        <div className="acts">
          <div className="seg" role="group" aria-label="View">
            <button aria-pressed={mode === "table"} onClick={() => setMode("table")}><Rows3 {...ICON} size={15} />Table</button>
            <button aria-pressed={mode === "status"} onClick={() => setMode("status")}><KanbanSquare {...ICON} size={15} />Board by status</button>
            <button aria-pressed={mode === "stage"} onClick={() => setMode("stage")}><KanbanSquare {...ICON} size={15} />Board by stage</button>
          </div>
          {!hub.readOnly && <button className="btn primary" onClick={() => setCreating(true)}><Plus {...ICON} />New item</button>}
        </div>
      </header>

      {empty ? (
        <EmptyState icon={<FolderOpen {...ICON} />} title="No item yet" body="Create your first item here, or import your Excel tracker from Settings to bring in the whole portfolio at once.">
          {!hub.readOnly && <button className="btn primary" onClick={() => setCreating(true)}><Plus {...ICON} />New item</button>}
          <button className="btn" onClick={() => go("settings")}>Import Excel tracker</button>
        </EmptyState>
      ) : (
        <>
          <section className="card !p-4" aria-label="Filters">
            <div className="flex flex-wrap items-center gap-2">
              <span className="relative min-w-[220px] flex-1">
                <Search {...ICON} size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                <input className="inp !pl-9" type="search" placeholder="Search titles, clients, notes, CR references" aria-label="Search" value={filters.search ?? ""} onChange={(e) => set({ search: e.target.value })} />
              </span>
              <Select className="!w-auto" aria-label="Saved views" value={viewId} onChange={applyView} options={views.map((v) => ({ value: v.id, label: v.name }))} placeholder={views.length ? "Saved views" : "No saved view"} />
              {viewId ? (
                <button className="btn" onClick={async () => { await hub.run((r) => r.deleteView(viewId), "View deleted"); setViewId(""); }}><Trash2 {...ICON} />Delete view</button>
              ) : (
                <button className="btn" onClick={() => setNaming("")}><Save {...ICON} />Save view</button>
              )}
              {mode === "table" && (
                <details className="relative">
                  <summary className="btn list-none [&::-webkit-details-marker]:hidden"><Columns3 {...ICON} />Columns</summary>
                  <div className="absolute right-0 z-20 mt-1.5 grid w-[210px] gap-1 rounded-xl border border-line bg-surface p-3 shadow-drawer">
                    {COLUMNS.map((c) => (
                      <label key={c.key} className="flex items-center gap-2 text-[14px]">
                        <input type="checkbox" className="h-4 w-4 accent-brand" checked={columns.includes(c.key)} disabled={c.key === "title"} onChange={() => toggleColumn(c.key)} />{c.label}
                      </label>
                    ))}
                  </div>
                </details>
              )}
            </div>
            <div className="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
              <Select className="sm" aria-label="Domain" value={filters.domain ?? ""} onChange={(v) => set({ domain: v })} options={refs.domains} placeholder="All domains" />
              <Select className="sm" aria-label="Type" value={filters.type ?? ""} onChange={(v) => set({ type: v })} options={ITEM_TYPES} placeholder="All types" />
              <Select className="sm" aria-label="Priority" value={filters.priority ?? ""} onChange={(v) => set({ priority: v })} options={[...PRIORITIES, "Not set"]} placeholder="All priorities" />
              <Select className="sm" aria-label="Attention" value={filters.attention ?? ""} onChange={(v) => set({ attention: v })} options={[...ATTENTIONS, "Not set"]} placeholder="All attention levels" />
              <Select className="sm" aria-label="Status" value={filters.status ?? ""} onChange={(v) => set({ status: v })} options={["All open", ...STATUSES]} placeholder="All statuses" />
              <Select className="sm" aria-label="Team" value={filters.team ?? ""} onChange={(v) => set({ team: v })} options={refs.teams} placeholder="All teams" />
              <Select className="sm" aria-label="Product" value={filters.product ?? ""} onChange={(v) => set({ product: v })} options={refs.products} placeholder="All products" />
              <Select className="sm" aria-label="Client" value={filters.client ?? ""} onChange={(v) => set({ client: v })} options={clients} placeholder="All clients" />
              <Select className="sm" aria-label="Alerts" value={filters.alert ?? ""} onChange={(v) => set({ alert: v })} options={[ANY_ALERT, ...ALERT_KINDS]} placeholder="With or without alerts" />
              {activeCount > 0 && <button className="btn sm ghost justify-self-start" onClick={() => { setFilters({ status: "All open" }); setViewId(""); }}><X {...ICON} />Clear {plural(activeCount, "filter")}</button>}
            </div>
          </section>

          {mode === "table" && (
            <section className="card scroll-x overflow-x-auto">
              <table className="pri">
                <thead>
                  <tr>
                    {COLUMNS.filter((c) => columns.includes(c.key)).map((c) => (
                      <th key={c.key} aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                        <button onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key && s.dir === 1 ? -1 : 1 }))}>
                          {c.label}{sort.key === c.key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((i) => (
                    <tr key={i.id} className="click rowin" style={{ animationDelay: `${Math.min(rows.indexOf(i), 14) * 28}ms` }} tabIndex={0} onClick={() => hub.openItem(i.id)} onKeyDown={(e) => e.key === "Enter" && hub.openItem(i.id)}>
                      {COLUMNS.filter((c) => columns.includes(c.key)).map((c) => <td key={c.key}>{cell(i, c.key)}</td>)}
                    </tr>
                  ))}
                  {!rows.length && <tr><td colSpan={columns.length} className="py-8 text-center text-ink-3">No item matches these filters. Clear a filter to see more.</td></tr>}
                </tbody>
              </table>
            </section>
          )}
          {mode === "status" && board(STATUSES, (i) => i.status, false)}
          {mode === "stage" && (filters.type ? (
            <>
              {board(STAGES[filters.type as ItemType], (i) => i.stage, !hub.readOnly)}
              {!hub.readOnly && <p className="foot">Drag a card to another column to change its stage. The change is written to the item journal.</p>}
            </>
          ) : (
            <div className="card flex flex-wrap items-center gap-3">
              <span className="text-ink-2">Stages depend on the item type. Choose a type to see its board:</span>
              {ITEM_TYPES.map((t) => <button key={t} className="btn sm" onClick={() => set({ type: t })}>{t}</button>)}
            </div>
          ))}
        </>
      )}

      {creating && <QuickCreate onClose={() => setCreating(false)} />}
      {naming !== null && (
        <Modal title="Save this view" onClose={() => setNaming(null)} width={420} footer={<>
          <button className="btn" onClick={() => setNaming(null)}>Cancel</button>
          <button className="btn primary" disabled={!naming.trim()} onClick={saveView}>Save view</button>
        </>}>
          <Field label="Name of the view" hint="Keeps the current filters and layout.">
            <input className="inp" value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === "Enter" && saveView()} data-autofocus placeholder="For example: IT escalations" />
          </Field>
        </Modal>
      )}
    </main>
  );
}
