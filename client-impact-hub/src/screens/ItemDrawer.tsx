import { useRef, useState } from "react";
import { Copy, PauseCircle, Pencil, PlayCircle, Plus, Trash2, X } from "lucide-react";
import { ALERT_HELP } from "../domain/alerts";
import { followUpEmail } from "../domain/email";
import { clientsLabel, ownerLabel } from "../domain/metrics";
import { StageTrack } from "../charts/charts";
import { addAction, addJournalEntry, confirmSuggestion, setHold, toggleAction, updateItem } from "../domain/ops";
import { JOURNAL_KINDS, type JournalKind, type SuggestedField } from "../domain/types";
import { dayOf, fmtDate, isoDay } from "../domain/util";
import { go } from "../state/router";
import { useHub } from "../state/store";
import { AttentionPill, copyText, ICON, NotSet, Pill, PriorityPill, Select, StatusPill, useDialog } from "../ui/kit";

export function ItemDrawer() {
  const hub = useHub();
  const ref = useRef<HTMLElement>(null);
  const close = () => hub.openItem(null);
  useDialog(ref, close);
  const [composer, setComposer] = useState(false);
  const [kind, setKind] = useState<JournalKind>("Update");
  const [date, setDate] = useState(isoDay());
  const [text, setText] = useState("");
  const [holding, setHolding] = useState(false);
  const [holdReason, setHoldReason] = useState("");
  const [act, setAct] = useState({ description: "", owner: "", dueDate: "" });

  const item = hub.items.find((i) => i.id === hub.openItemId);
  if (!item) return null;
  const ro = hub.readOnly;
  const journal = hub.data.journal
    .filter((j) => j.itemId === item.id && (!hub.viewed || dayOf(j.date) <= hub.today))
    .sort((a, b) => b.date.localeCompare(a.date));
  const actions = hub.data.actions.filter((a) => a.itemId === item.id).sort((a, b) => (a.status === b.status ? (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9") : a.status === "Open" ? -1 : 1));
  const alerts = hub.alerts.get(item.id) ?? [];
  const sug = (f: SuggestedField) =>
    item.suggested?.includes(f) ? (
      ro ? <span className="sug">suggested</span> : (
        <button className="sug" title="Suggested by the import. Click to confirm." onClick={() => hub.run((r) => confirmSuggestion(r, item.id, f))}>suggested, confirm</button>
      )
    ) : null;
  const owners = [...hub.data.refs.people.map((p) => p.name), ...hub.data.refs.teams];

  const saveUpdate = async () => {
    if (!text.trim()) return;
    await hub.run((r) => addJournalEntry(r, item.id, kind, text, date, hub.user?.name), "Update added to the journal");
    setText("");
    setComposer(false);
  };
  const saveAction = async () => {
    if (!act.description.trim() || !act.owner) return;
    await hub.run((r) => addAction(r, { itemId: item.id, description: act.description, owner: act.owner, dueDate: act.dueDate || undefined }));
    setAct({ description: "", owner: "", dueDate: "" });
  };
  const copyMail = async () => {
    const ok = await copyText(followUpEmail(item, actions.find((a) => a.status === "Open")));
    hub.notify(ok ? "Follow-up email copied to the clipboard" : "The browser blocked the clipboard. Select the text manually from the item instead.", ok ? "ok" : "error");
  };

  return (
    <>
      <div className="scrim" onClick={close} />
      <aside ref={ref} className="drawer" role="dialog" aria-modal="true" aria-label={`Item ${item.ref} details`} data-dialog>
        <div className="dh">
          <div className="row">
            <span className="text-[13px] text-ink-3">#{item.ref} {item.domain}</span>
            <PriorityPill p={item.priority} />
            <AttentionPill a={item.attention} />
            <StatusPill s={item.status} />
            <button className="iconbtn ml-auto" onClick={close} aria-label="Close" data-autofocus><X {...ICON} /></button>
          </div>
          <h3>{item.title}</h3>
          <p>{clientsLabel(item)}</p>
          {alerts.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {alerts.map((a) => (
                <Pill key={a} tone={a === "Overdue" || a === "Critical not escalated" ? "crit" : "gold"} title={ALERT_HELP[a]}>{a}</Pill>
              ))}
            </div>
          )}
        </div>

        <div className="db">
          <div className="exec">
            <h4 className="h4">Executive summary, shown to ExCo</h4>
            <p>{item.executiveSummary || <NotSet label="Not written yet" />}</p>
            {item.excoAsk && (
              <p className="mt-2 !text-[14px] text-ink-2"><span className="font-medium text-brand">Ask to ExCo: </span>{item.excoAsk}</p>
            )}
          </div>

          <div>
            <h4 className="h4">Progress, {item.type.toLowerCase()}</h4>
            <StageTrack type={item.type} stage={item.stage} onPick={ro ? undefined : (st) => hub.run((r) => updateItem(r, item.id, { stage: st }), `Stage set to ${st}`)} />
          </div>

          {item.holdReason && (
            <div className="rounded-xl bg-surface-2 px-4 py-3 text-[14px]">
              <span className="font-medium">On hold. </span>{item.holdReason}
            </div>
          )}

          <dl className="facts">
            <div><dt>Owner</dt><dd>{ownerLabel(item) || <NotSet />}</dd></div>
            <div><dt>Named accountable</dt><dd>{item.accountable ?? <NotSet />}</dd></div>
            <div><dt>Target date</dt><dd>{item.targetDate ? <span className={alerts.includes("Overdue") ? "font-medium text-crit" : ""}>{fmtDate(item.targetDate)}</span> : <NotSet />}</dd></div>
            <div><dt>Impact</dt><dd>{item.impactNature ?? <NotSet />}</dd></div>
            <div><dt>Type</dt><dd>{item.type}{sug("type")}</dd></div>
            <div><dt>Stage</dt><dd>{item.stage}</dd></div>
            <div><dt>Product</dt><dd>{item.product ?? <NotSet />}{sug("product")}</dd></div>
            <div><dt>Region or segment</dt><dd>{[item.region, ...item.segments].filter(Boolean).join(", ") || <NotSet />}</dd></div>
            <div><dt>CR references</dt><dd>{item.crRefs.join(", ") || "None"}</dd></div>
            <div><dt>Opened</dt><dd>{item.openedDate ? fmtDate(item.openedDate, true) : <NotSet />}{item.closedAt ? `, closed ${fmtDate(item.closedAt, true)}` : ""}</dd></div>
          </dl>

          <div>
            <h4 className="h4">Working notes</h4>
            {composer && !ro && (
              <div className="mb-4 rounded-xl border border-line p-3">
                <div className="mb-2 flex gap-2">
                  <Select className="sm !w-auto" aria-label="Kind of note" value={kind} onChange={(v) => setKind(v as JournalKind)} options={JOURNAL_KINDS} />
                  <input className="inp sm !w-auto" type="date" aria-label="Date" value={date} max={isoDay()} onChange={(e) => setDate(e.target.value || isoDay())} />
                </div>
                <textarea className="inp" rows={3} placeholder="What happened, in your own words. Earlier notes are kept." value={text} onChange={(e) => setText(e.target.value)} data-autofocus autoFocus />
                <div className="mt-2 flex justify-end gap-2">
                  <button className="btn sm" onClick={() => setComposer(false)}>Cancel</button>
                  <button className="btn sm primary" disabled={!text.trim()} onClick={saveUpdate}>Save update</button>
                </div>
              </div>
            )}
            {journal.length ? (
              <div className="log">
                {journal.map((j) => (
                  <div key={j.id} className={j.author === "System" ? "auto" : ""}>
                    <small>{j.kind}, {fmtDate(j.date, true)}{j.author && j.author !== "System" ? `, ${j.author}` : ""}</small>
                    {j.text}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[14px] text-ink-3">No note yet. Use "Add update" to start the history.</p>
            )}
          </div>

          <div>
            <h4 className="h4">Actions</h4>
            <div className="flex flex-col gap-2">
              {actions.map((a) => {
                const late = a.status === "Open" && a.dueDate && a.dueDate < hub.today;
                return (
                  <label key={a.id} className="flex items-start gap-2.5 text-[14px]">
                    <input type="checkbox" className="mt-1 h-4 w-4 accent-brand" checked={a.status === "Done"} disabled={ro} onChange={() => hub.run((r) => toggleAction(r, a))} />
                    <span className={a.status === "Done" ? "text-ink-3 line-through" : ""}>
                      {a.description}
                      <span className={`block text-[12.5px] ${late ? "font-medium text-crit" : "text-ink-3"}`}>
                        {a.owner}{a.dueDate ? `, due ${fmtDate(a.dueDate, true)}` : ", no due date"}{late ? ", overdue" : ""}
                      </span>
                    </span>
                    {!ro && (
                      <button className="ml-auto border-0 bg-transparent p-1 text-ink-3 hover:text-crit" aria-label={`Delete action: ${a.description}`} onClick={(e) => { e.preventDefault(); hub.run((r) => r.deleteActions([a.id])); }}>
                        <Trash2 {...ICON} size={15} />
                      </button>
                    )}
                  </label>
                );
              })}
              {!actions.length && <p className="text-[14px] text-ink-3">No action yet.</p>}
            </div>
            {!ro && (
              <div className="mt-3 grid grid-cols-[minmax(0,1fr)_130px_130px_auto] gap-2 max-[520px]:grid-cols-1">
                <input className="inp sm" placeholder="New action" aria-label="New action" value={act.description} onChange={(e) => setAct({ ...act, description: e.target.value })} onKeyDown={(e) => e.key === "Enter" && saveAction()} />
                <Select className="sm" aria-label="Action owner" value={act.owner} onChange={(v) => setAct({ ...act, owner: v })} options={owners} placeholder="Owner" />
                <input className="inp sm" type="date" aria-label="Due date" value={act.dueDate} onChange={(e) => setAct({ ...act, dueDate: e.target.value })} />
                <button className="btn sm" disabled={!act.description.trim() || !act.owner} onClick={saveAction} aria-label="Add action"><Plus {...ICON} /></button>
              </div>
            )}
          </div>

          <div>
            <h4 className="h4">Request</h4>
            <div className="req">{item.request || "No request recorded."}</div>
          </div>

          {!ro && item.status !== "Closed" && (
            <div>
              {holding ? (
                <div className="flex gap-2">
                  <input className="inp sm" placeholder="Reason for the hold" aria-label="Reason for the hold" value={holdReason} onChange={(e) => setHoldReason(e.target.value)} autoFocus />
                  <button className="btn sm primary" disabled={!holdReason.trim()} onClick={async () => { await hub.run((r) => setHold(r, item.id, holdReason), "Item put on hold"); setHolding(false); setHoldReason(""); }}>Confirm</button>
                  <button className="btn sm" onClick={() => setHolding(false)}>Cancel</button>
                </div>
              ) : item.holdReason ? (
                <button className="btn sm" onClick={() => hub.run((r) => setHold(r, item.id, null), "Hold released")}><PlayCircle {...ICON} />Release hold</button>
              ) : (
                <button className="btn sm" onClick={() => setHolding(true)}><PauseCircle {...ICON} />Put on hold</button>
              )}
            </div>
          )}
        </div>

        <div className="df">
          {ro ? (
            <span className="self-center text-[13px] text-ink-3">Snapshot of the review of {fmtDate(hub.today)}, read only.</span>
          ) : (
            <>
              <button className="btn primary" onClick={() => setComposer(true)}><Plus {...ICON} />Add update</button>
              <button className="btn" onClick={() => { close(); go(`item/${item.id}`); }}><Pencil {...ICON} />Edit item</button>
            </>
          )}
          <button className="btn" onClick={copyMail}><Copy {...ICON} />Copy follow-up email</button>
        </div>
      </aside>
    </>
  );
}
