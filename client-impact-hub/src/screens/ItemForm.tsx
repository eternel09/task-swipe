import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";
import { STAGES, statusForStage, stageForType } from "../domain/lifecycle";
import { addRefValue, createItem, updateItem } from "../domain/ops";
import { ATTENTIONS, CLIENT_SCOPES, IMPACT_NATURES, ITEM_TYPES, PRIORITIES, type Attention, type ClientScope, type ImpactNature, type Item, type ItemType, type Priority, type RefListKey } from "../domain/types";
import { isoDay, makeShortTitle } from "../domain/util";
import { go } from "../state/router";
import { useHub } from "../state/store";
import { MultiPick, RefSelect } from "../ui/pickers";
import { EmptyState, Field, ICON, Select, StatusPill } from "../ui/kit";

interface FormState {
  title: string; shortTitle: string; shortEdited: boolean; domain: string; type: ItemType; stage: string;
  priority: string; attention: string; impactNature: string; product: string;
  clientScope: ClientScope; clients: string[]; segments: string[]; region: string;
  leadTeam: string; involvedTeams: string[]; accountable: string; targetDate: string; openedDate: string;
  crRefs: string; request: string; executiveSummary: string; excoAsk: string; onHold: boolean; holdReason: string;
}

const fromItem = (i: Item): FormState => ({
  title: i.title, shortTitle: i.shortTitle, shortEdited: true, domain: i.domain, type: i.type, stage: i.stage,
  priority: i.priority ?? "", attention: i.attention ?? "", impactNature: i.impactNature ?? "", product: i.product ?? "",
  clientScope: i.clientScope, clients: i.clients, segments: i.segments, region: i.region ?? "",
  leadTeam: i.leadTeam, involvedTeams: i.involvedTeams, accountable: i.accountable ?? "", targetDate: i.targetDate?.slice(0, 10) ?? "", openedDate: i.openedDate?.slice(0, 10) ?? "",
  crRefs: i.crRefs.join(", "), request: i.request, executiveSummary: i.executiveSummary, excoAsk: i.excoAsk ?? "", onHold: !!i.holdReason, holdReason: i.holdReason ?? "",
});

const blank = (domain: string): FormState => ({
  title: "", shortTitle: "", shortEdited: false, domain, type: "Problem", stage: STAGES.Problem[0], priority: "", attention: "", impactNature: "", product: "",
  clientScope: "Multiple clients", clients: [], segments: [], region: "", leadTeam: "", involvedTeams: [], accountable: "", targetDate: "", openedDate: isoDay(),
  crRefs: "", request: "", executiveSummary: "", excoAsk: "", onHold: false, holdReason: "",
});

const draftKey = (id?: string) => `client-impact-hub:draft:${id ?? "new"}`;
const readDraft = (id?: string): FormState | null => {
  try {
    const raw = localStorage.getItem(draftKey(id));
    return raw ? (JSON.parse(raw) as FormState) : null;
  } catch {
    return null;
  }
};
const clearDraft = (id?: string) => { try { localStorage.removeItem(draftKey(id)); } catch { /* storage unavailable */ } };

export function ItemForm({ id }: { id?: string }) {
  const hub = useHub();
  const { refs } = hub.data;
  const existing = id ? hub.data.items.find((i) => i.id === id) : undefined;
  const initial = useMemo(() => (existing ? fromItem(existing) : blank(refs.domains[0] ?? "")), [existing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [restored] = useState(() => readDraft(id));
  const [f, setF] = useState<FormState>(restored ?? initial);
  const [showRestored, setShowRestored] = useState(!!restored);
  const [tried, setTried] = useState(false);
  const dirty = useRef(false);
  const up = (patch: Partial<FormState>) => { dirty.current = true; setF((s) => ({ ...s, ...patch })); };

  // Automatic draft: nothing typed is lost if the page is closed or reloaded.
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => { try { localStorage.setItem(draftKey(id), JSON.stringify(f)); } catch { /* storage unavailable */ } }, 300);
    return () => clearTimeout(t);
  }, [f, id]);

  if (hub.readOnly) {
    return <main className="page"><EmptyState icon={<ArrowLeft {...ICON} />} title="Reviews are read only" body="Go back to live data to edit an item."><button className="btn primary" onClick={() => { hub.setViewedId(null); }}>Back to live data</button></EmptyState></main>;
  }
  if (id && !existing) {
    return <main className="page"><EmptyState icon={<ArrowLeft {...ICON} />} title="This item no longer exists" body="It may have been deleted or replaced by an import."><button className="btn primary" onClick={() => go("portfolio")}>Back to the portfolio</button></EmptyState></main>;
  }

  const short = f.shortEdited ? f.shortTitle : makeShortTitle(f.title);
  const crList = f.crRefs.split(/[,;\s]+/).map((c) => c.trim().toUpperCase()).filter(Boolean);
  const errors: Partial<Record<keyof FormState, string>> = {
    title: !f.title.trim() ? "Give the item a title." : "",
    shortTitle: !short.trim() ? "A short title is needed for the tiles." : short.length > 32 ? `${short.length} characters. Shorten it to 32 at most.` : "",
    domain: !f.domain ? "Choose a domain." : "",
    leadTeam: !f.leadTeam ? "Choose the team that leads the item." : "",
    clients: f.clientScope === "Named clients" && !f.clients.length ? "Select at least one client, or switch to multiple clients." : "",
    crRefs: crList.some((c) => !/^[A-Z]{2,6}\d{2,}$/.test(c)) ? "Use references such as GDA19760, separated by commas." : "",
    holdReason: f.onHold && !f.holdReason.trim() ? "Give the reason for the hold. It is recorded in the journal." : "",
  };
  const e = (k: keyof FormState) => (tried ? errors[k] : "") || undefined;
  const status = f.onHold && f.stage !== "Closed" ? "On hold" : statusForStage(f.type, f.stage);
  const addTo = (key: RefListKey) => (v: string) => hub.run((r) => addRefValue(r, key, v));

  const save = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) {
      hub.notify("Some fields need your attention. They are marked in red.", "error");
      document.querySelector<HTMLElement>(".inp.bad")?.focus();
      return;
    }
    const patch = {
      title: f.title, shortTitle: short, domain: f.domain, type: f.type, stage: f.stage,
      priority: (f.priority || undefined) as Priority | undefined, attention: (f.attention || undefined) as Attention | undefined,
      impactNature: (f.impactNature || undefined) as ImpactNature | undefined, product: f.product || undefined,
      clientScope: f.clientScope, clients: f.clients, segments: f.segments, region: f.region || undefined,
      leadTeam: f.leadTeam, involvedTeams: f.involvedTeams, accountable: f.accountable || undefined,
      targetDate: f.targetDate || undefined, openedDate: f.openedDate || undefined, crRefs: crList,
      request: f.request.trim(), executiveSummary: f.executiveSummary.trim(), excoAsk: f.excoAsk.trim() || undefined,
      holdReason: f.onHold ? f.holdReason.trim() : undefined,
    };
    const saved = await hub.run((r) => (existing ? updateItem(r, existing.id, patch) : createItem(r, patch)), existing ? "Item saved" : "Item created");
    if (!saved) return;
    clearDraft(id);
    go("portfolio");
    hub.openItem(saved.id);
  };
  const cancel = () => { clearDraft(id); go("portfolio"); if (existing) hub.openItem(existing.id); };
  const remove = async () => {
    if (!existing) return;
    if (!(await hub.confirm({ title: `Delete item #${existing.ref}?`, body: "The item, its journal and its actions are removed. Saved reviews keep their snapshot. This cannot be undone, except by restoring a backup.", action: "Delete item" }))) return;
    await hub.run((r) => r.deleteItems([existing.id]), "Item deleted");
    clearDraft(id);
    go("portfolio");
  };

  return (
    <main className="page !max-w-[980px]">
      <header className="top">
        <div>
          <h1>{existing ? `Edit item #${existing.ref}` : "New item"}</h1>
          <p>Every value comes from a list, so the same thing is never spelled two ways.</p>
        </div>
        <div className="acts">
          <button className="btn" onClick={cancel}>Cancel</button>
          <button className="btn primary" onClick={save}>{existing ? "Save changes" : "Create item"}</button>
        </div>
      </header>

      {showRestored && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft px-4 py-2.5 text-[14px] text-brand" role="status">
          An unsaved draft of this form was restored.
          <button className="btn sm" onClick={() => { clearDraft(id); dirty.current = false; setF(initial); setShowRestored(false); }}>Discard the draft</button>
        </div>
      )}

      <section className="card">
        <div className="chead"><h2>Item</h2></div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 max-[640px]:grid-cols-1">
          <Field label="Title" error={e("title")} className="col-span-full">
            <input className={`inp ${e("title") ? "bad" : ""}`} value={f.title} onChange={(ev) => up({ title: ev.target.value })} autoFocus={!existing} />
          </Field>
          <Field label={`Short title for tiles (${short.length}/32)`} error={e("shortTitle")} hint="Generated from the title until you change it.">
            <input className={`inp ${e("shortTitle") ? "bad" : ""}`} value={short} onChange={(ev) => up({ shortTitle: ev.target.value, shortEdited: true })} />
          </Field>
          <Field label="Domain" error={e("domain")}>
            <Select value={f.domain} onChange={(v) => up({ domain: v })} options={refs.domains} placeholder="Choose" bad={!!e("domain")} />
          </Field>
          <Field label="Type">
            <Select value={f.type} onChange={(v) => up({ type: v as ItemType, stage: stageForType(v as ItemType, f.stage) })} options={ITEM_TYPES} />
          </Field>
          <Field label="Stage" hint="The ExCo status is deduced from the stage.">
            <span className="flex items-center gap-2.5">
              <Select value={f.stage} onChange={(v) => up({ stage: v })} options={STAGES[f.type]} />
              <StatusPill s={status} />
            </span>
          </Field>
          <div className="col-span-full">
            <label className="flex items-center gap-2 text-[14px]">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={f.onHold} disabled={f.stage === "Closed"} onChange={(ev) => up({ onHold: ev.target.checked })} />
              Put this item on hold manually
            </label>
            {f.onHold && (
              <Field label="Reason for the hold" error={e("holdReason")} className="mt-2">
                <input className={`inp ${e("holdReason") ? "bad" : ""}`} value={f.holdReason} onChange={(ev) => up({ holdReason: ev.target.value })} />
              </Field>
            )}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="chead"><h2>Classification</h2></div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 max-[640px]:grid-cols-1">
          <Field label="Priority"><Select value={f.priority} onChange={(v) => up({ priority: v })} options={PRIORITIES} placeholder="Not set" /></Field>
          <Field label="Management attention"><Select value={f.attention} onChange={(v) => up({ attention: v })} options={ATTENTIONS} placeholder="Not set" /></Field>
          <Field label="Nature of impact"><Select value={f.impactNature} onChange={(v) => up({ impactNature: v })} options={IMPACT_NATURES} placeholder="Not set" /></Field>
          <div><span className="lbl">Product</span><RefSelect label="Product" value={f.product} onChange={(v) => up({ product: v })} options={refs.products} onAdd={addTo("products")} /></div>
        </div>
      </section>

      <section className="card">
        <div className="chead"><h2>Clients</h2></div>
        <div className="flex flex-col gap-3.5">
          <div className="seg self-start" role="group" aria-label="Client scope">
            {CLIENT_SCOPES.map((s) => <button type="button" key={s} aria-pressed={f.clientScope === s} onClick={() => up({ clientScope: s })}>{s}</button>)}
          </div>
          {f.clientScope === "Named clients" && (
            <div>
              <span className="lbl">Clients</span>
              <MultiPick label="Clients" options={[...new Set([...hub.data.customers.map((c) => c.name), ...refs.clients])].sort((a, b) => a.localeCompare(b))} value={f.clients} onChange={(v) => up({ clients: v })} />
              <span className="mt-1.5 block text-[12.5px] text-ink-3">Customers are created in Customers.</span>
              {e("clients") && <span className="mt-1 block text-[12.5px] text-crit">{e("clients")}</span>}
            </div>
          )}
          <div><span className="lbl">Segments</span><MultiPick label="Segments" options={refs.segments} value={f.segments} onChange={(v) => up({ segments: v })} /></div>
          <Field label="Region" className="max-w-[320px]"><Select value={f.region} onChange={(v) => up({ region: v })} options={refs.regions} placeholder="Not set" /></Field>
        </div>
      </section>

      <section className="card">
        <div className="chead"><h2>Ownership and dates</h2></div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 max-[640px]:grid-cols-1">
          <Field label="Lead team" error={e("leadTeam")}>
            <Select value={f.leadTeam} onChange={(v) => up({ leadTeam: v, involvedTeams: f.involvedTeams.includes(v) || !v ? f.involvedTeams : [v, ...f.involvedTeams] })} options={refs.teams} placeholder="Choose" bad={!!e("leadTeam")} />
          </Field>
          <Field label="Named accountable" hint={refs.people.length ? "A person, not a team." : "Add people in Settings, Referentials."}>
            <Select value={f.accountable} onChange={(v) => up({ accountable: v })} options={refs.people.map((p) => ({ value: p.name, label: `${p.name}, ${p.team}` }))} placeholder="Not set" />
          </Field>
          <div className="col-span-full"><span className="lbl">Teams involved</span><MultiPick label="Teams involved" options={refs.teams} value={f.involvedTeams} onChange={(v) => up({ involvedTeams: v })} locked={f.leadTeam ? [f.leadTeam] : []} /></div>
          <Field label="Target date"><input className="inp" type="date" value={f.targetDate} onChange={(ev) => up({ targetDate: ev.target.value })} /></Field>
          <Field label="Opened on"><input className="inp" type="date" value={f.openedDate} onChange={(ev) => up({ openedDate: ev.target.value })} /></Field>
        </div>
      </section>

      <section className="card">
        <div className="chead"><h2>What the ExCo sees</h2></div>
        <div className="flex flex-col gap-3.5">
          <Field label="Executive summary" hint="In English. This is the decision or next action shown in the review and on the slides.">
            <textarea className="inp" rows={3} value={f.executiveSummary} onChange={(ev) => up({ executiveSummary: ev.target.value })} />
          </Field>
          <Field label="Ask to ExCo" hint={f.attention === "Decision needed" ? "The precise decision you request. Shown on the decisions slide." : "Used when attention is Decision needed."}>
            <textarea className="inp" rows={2} value={f.excoAsk} onChange={(ev) => up({ excoAsk: ev.target.value })} />
          </Field>
          <Field label="Request" hint="The original need or enhancement requested, in the language it was written.">
            <textarea className="inp" rows={4} value={f.request} onChange={(ev) => up({ request: ev.target.value })} />
          </Field>
          <Field label="CR references" error={e("crRefs")} hint="For example GDA19760. Separate several references with commas." className="max-w-[420px]">
            <input className={`inp ${e("crRefs") ? "bad" : ""}`} value={f.crRefs} onChange={(ev) => up({ crRefs: ev.target.value })} />
          </Field>
        </div>
      </section>

      <div className="flex flex-wrap gap-2.5">
        <button className="btn primary" onClick={save}>{existing ? "Save changes" : "Create item"}</button>
        <button className="btn" onClick={cancel}>Cancel</button>
        {existing && <button className="btn danger ml-auto" onClick={remove}><Trash2 {...ICON} />Delete item</button>}
      </div>
    </main>
  );
}
