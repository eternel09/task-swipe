import { useState } from "react";
import { ArrowDown, ArrowUp, CalendarDays, CalendarPlus, Eye, GitCompareArrows, MonitorPlay, Pencil, Plus, Trash2 } from "lucide-react";
import { compare, kpis, sortReviews, type Comparison } from "../domain/metrics";
import { startReview } from "../domain/ops";
import type { Item, Review } from "../domain/types";
import { fmtDate, isoDay, plural } from "../domain/util";
import { useHub } from "../state/store";
import { ATT_SHORT, EmptyState, Field, ICON, Modal, TONE, type Tone } from "../ui/kit";

/** "High → Critical, Decision → Escalation" */
export function changeLabel(was: Item | undefined, now: Item): string {
  if (!was) return "";
  const parts: string[] = [];
  if (was.priority !== now.priority) parts.push(`${was.priority ?? "Not set"} → ${now.priority ?? "Not set"}`);
  if (was.attention !== now.attention) parts.push(`${was.attention ? ATT_SHORT[was.attention] : "Not set"} → ${now.attention ? ATT_SHORT[now.attention] : "Not set"}`);
  return parts.join(", ");
}

function ManagementActionsEditor({ review, onClose }: { review: Review; onClose: () => void }) {
  const hub = useHub();
  const [list, setList] = useState(review.managementActions.length ? review.managementActions : [""]);
  const set = (i: number, v: string) => setList(list.map((x, j) => (j === i ? v : x)));
  const move = (i: number, d: number) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setList(next);
  };
  const save = async () => {
    await hub.run((r) => r.putReview({ ...review, managementActions: list.map((s) => s.trim()).filter(Boolean) }), "Management actions saved");
    onClose();
  };
  return (
    <Modal title={`Management actions required, ${fmtDate(review.asOf, true)}`} onClose={onClose} width={720} footer={<>
      <button className="btn mr-auto" onClick={() => setList([...list, ""])}><Plus {...ICON} />Add a point</button>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" onClick={save}>Save</button>
    </>}>
      <p className="mb-3 text-[14px] text-ink-2">These points are the last slide of the presentation. Write them in English, one request per line.</p>
      <div className="flex flex-col gap-2.5">
        {list.map((v, i) => (
          <div key={i} className="flex items-start gap-2">
            <span className="num mt-1.5 grid h-7 w-7 flex-none place-items-center rounded-full bg-brand text-[13px] text-white">{i + 1}</span>
            <textarea className="inp" rows={2} value={v} aria-label={`Point ${i + 1}`} onChange={(e) => set(i, e.target.value)} data-autofocus={i === 0 ? true : undefined} />
            <div className="flex flex-col gap-1">
              <button className="iconbtn !h-7 !w-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move point ${i + 1} up`}><ArrowUp {...ICON} /></button>
              <button className="iconbtn !h-7 !w-7" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label={`Move point ${i + 1} down`}><ArrowDown {...ICON} /></button>
            </div>
            <button className="iconbtn !h-7 !w-7 mt-1.5" onClick={() => setList(list.filter((_, j) => j !== i))} aria-label={`Remove point ${i + 1}`}><Trash2 {...ICON} /></button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

const GROUPS: { key: keyof Comparison; label: string; tone: Tone; help: string }[] = [
  { key: "added", label: "New", tone: "brand", help: "Not in the earlier review" },
  { key: "closed", label: "Closed", tone: "info", help: "Closed between the two reviews" },
  { key: "worsened", label: "Worsened", tone: "crit", help: "Priority or attention raised" },
  { key: "improved", label: "Improved", tone: "info", help: "Priority or attention lowered" },
  { key: "unchanged", label: "Unchanged", tone: "neutral", help: "Same priority and attention" },
];

function CompareView({ from, to, toItems }: { from: Review; to: string; toItems: Item[] }) {
  const c = compare(from.snapshot, toItems);
  const before = new Map(from.snapshot.map((i) => [i.id, i]));
  return (
    <div>
      <p className="sub mb-3">From the review of {fmtDate(from.asOf)} to {to}.</p>
      <div className="grid grid-cols-5 gap-3 max-[1180px]:grid-cols-2 max-[640px]:grid-cols-1">
        {GROUPS.map((g) => (
          <div key={g.key} className="rounded-tile bg-surface-2 p-3.5">
            <div className="flex items-baseline gap-2">
              <span className="num text-[30px] font-light leading-none" style={{ color: TONE[g.tone].t }}>{c[g.key].length}</span>
              <span className="font-medium">{g.label}</span>
            </div>
            <p className="mb-2 text-[12.5px] text-ink-3">{g.help}</p>
            <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[13.5px]">
              {c[g.key].map((i) => (
                <li key={i.id}>
                  <span className="text-ink-3">#{i.ref}</span> {i.shortTitle}
                  {(g.key === "worsened" || g.key === "improved") && <span className="block text-[12.5px] text-ink-2">{changeLabel(before.get(i.id), i)}</span>}
                </li>
              ))}
              {!c[g.key].length && <li className="text-ink-3">None</li>}
            </ul>
          </div>
        ))}
      </div>
      {c.removed.length > 0 && <p className="foot mt-3">{plural(c.removed.length, "open item")} of the earlier review no longer {c.removed.length === 1 ? "exists" : "exist"} ({c.removed.map((i) => `#${i.ref}`).join(", ")}).</p>}
    </div>
  );
}

export function Reviews() {
  const hub = useHub();
  const reviews = sortReviews(hub.data.reviews).reverse();
  const [starting, setStarting] = useState(false);
  const [form, setForm] = useState({ asOf: isoDay(), title: "Client impact review", presenter: "" });
  const [editing, setEditing] = useState<Review | null>(null);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("live");

  const from = reviews.find((r) => r.id === fromId) ?? reviews[0];
  const toReview = toId === "live" ? null : reviews.find((r) => r.id === toId) ?? null;
  const sameDay = hub.data.reviews.some((r) => r.asOf === form.asOf);

  const start = async () => {
    const r = await hub.run((repo) => startReview(repo, form), `Review of ${fmtDate(form.asOf, true)} saved with ${plural(hub.data.items.length, "item")}`);
    setStarting(false);
    if (r) setEditing(r);
  };
  const remove = async (r: Review) => {
    if (!(await hub.confirm({ title: `Delete the review of ${fmtDate(r.asOf, true)}?`, body: "Its frozen snapshot is removed and the trends that used it change. Live items are not touched.", action: "Delete review" }))) return;
    if (hub.viewed?.id === r.id) hub.setViewedId(null);
    await hub.run((repo) => repo.deleteReview(r.id), "Review deleted");
  };

  return (
    <main className="page">
      <header className="top">
        <div>
          <h1>Reviews</h1>
          <p>Each review freezes the portfolio at a date, so the next one shows what changed.</p>
        </div>
        <div className="acts">
          <button className="btn primary" disabled={!hub.data.items.length} onClick={() => { setForm({ asOf: isoDay(), title: "Client impact review", presenter: reviews[0]?.presenter ?? "" }); setStarting(true); }}><CalendarPlus {...ICON} />Start new review</button>
        </div>
      </header>

      {!reviews.length && (
        <EmptyState icon={<CalendarDays {...ICON} />} title="No review saved yet" body={hub.data.items.length ? "Start a review before each committee. The hub freezes a snapshot of every item, and from the second review on, indicators show the change." : "Add or import items first, then start your first review."}>
          {hub.data.items.length > 0 && <button className="btn primary" onClick={() => setStarting(true)}><CalendarPlus {...ICON} />Start new review</button>}
        </EmptyState>
      )}

      {reviews.length > 0 && (
        <section className="card">
          <div className="chead"><h2>Saved reviews</h2><p className="sub">{plural(reviews.length, "review")}</p></div>
          <div className="scroll-x overflow-x-auto">
            <table className="pri">
              <thead><tr><th>As of</th><th>Title</th><th>Open</th><th>Critical</th><th>High</th><th>No target date</th><th>Management actions</th><th /></tr></thead>
              <tbody>
                {reviews.map((r) => {
                  const k = kpis(r.snapshot);
                  return (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap font-medium">{fmtDate(r.asOf)}{hub.viewed?.id === r.id && <span className="ml-2 text-[12.5px] font-normal text-brand">open now</span>}</td>
                      <td className="t">{r.title}<span className="block">{r.presenter || "No presenter"}</span></td>
                      <td className="num">{k.open}</td>
                      <td className="num">{k.critical}</td>
                      <td className="num">{k.high}</td>
                      <td className="num">{k.noTarget}</td>
                      <td className="num">{r.managementActions.length ? plural(r.managementActions.length, "point") : <span className="warn">To write</span>}</td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button className="btn sm" onClick={() => { hub.setViewedId(r.id); location.hash = "#/"; }}><Eye {...ICON} />Open</button>
                          <button className="btn sm" onClick={() => { hub.setViewedId(r.id); hub.setPresenting(true); }}><MonitorPlay {...ICON} />Present</button>
                          <button className="btn sm" onClick={() => setEditing(r)}><Pencil {...ICON} />Management actions</button>
                          <button className="btn sm danger" onClick={() => remove(r)} aria-label={`Delete the review of ${fmtDate(r.asOf, true)}`}><Trash2 {...ICON} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {reviews.length > 0 && from && (
        <section className="card">
          <div className="chead flex-wrap">
            <h2 className="flex items-center gap-2"><GitCompareArrows {...ICON} size={18} />Compare</h2>
            <div className="ml-auto flex flex-wrap items-center gap-2 text-[14px] text-ink-2">
              <select className="inp sm !w-auto" aria-label="Earlier review" value={from.id} onChange={(e) => setFromId(e.target.value)}>
                {reviews.map((r) => <option key={r.id} value={r.id}>Review of {fmtDate(r.asOf, true)}</option>)}
              </select>
              with
              <select className="inp sm !w-auto" aria-label="Later review" value={toId} onChange={(e) => setToId(e.target.value)}>
                <option value="live">Live data</option>
                {reviews.filter((r) => r.id !== from.id).map((r) => <option key={r.id} value={r.id}>Review of {fmtDate(r.asOf, true)}</option>)}
              </select>
            </div>
          </div>
          {toReview && toReview.asOf < from.asOf ? (
            <CompareView from={toReview} to={`the review of ${fmtDate(from.asOf)}`} toItems={from.snapshot} />
          ) : (
            <CompareView from={from} to={toReview ? `the review of ${fmtDate(toReview.asOf)}` : "live data"} toItems={toReview ? toReview.snapshot : hub.data.items} />
          )}
        </section>
      )}

      {starting && (
        <Modal title="Start new review" onClose={() => setStarting(false)} width={480} footer={<>
          <button className="btn" onClick={() => setStarting(false)}>Cancel</button>
          <button className="btn primary" disabled={!form.asOf} onClick={start}>Freeze snapshot</button>
        </>}>
          <div className="flex flex-col gap-3.5">
            <p className="text-[14px] text-ink-2">The {plural(hub.data.items.length, "item")} of the portfolio are copied as they are now. You can keep working afterwards: the review will not change.</p>
            <Field label="As of" hint={sameDay ? "A review already exists at this date. Both will be kept." : undefined}>
              <input type="date" className="inp" value={form.asOf} onChange={(e) => setForm({ ...form, asOf: e.target.value })} data-autofocus />
            </Field>
            <Field label="Title"><input className="inp" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <Field label="Presenter"><input className="inp" value={form.presenter} onChange={(e) => setForm({ ...form, presenter: e.target.value })} placeholder="Optional" /></Field>
          </div>
        </Modal>
      )}
      {editing && <ManagementActionsEditor review={hub.data.reviews.find((r) => r.id === editing.id) ?? editing} onClose={() => setEditing(null)} />}
    </main>
  );
}
