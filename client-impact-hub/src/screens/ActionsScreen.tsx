import { useState } from "react";
import { CalendarClock, Copy, ExternalLink, ListChecks } from "lucide-react";
import { followUpEmail } from "../domain/email";
import { postponeAction, toggleAction } from "../domain/ops";
import type { Action } from "../domain/types";
import { addDays, fmtDate, plural } from "../domain/util";
import { useHub } from "../state/store";
import { copyText, EmptyState, ICON } from "../ui/kit";

type Bucket = "Overdue" | "This week" | "Later";

export function ActionsScreen() {
  const hub = useHub();
  const [showDone, setShowDone] = useState(false);
  const [team, setTeam] = useState("");
  const today = hub.today;
  const weekEnd = addDays(today, 7);
  const itemOf = new Map(hub.data.items.map((i) => [i.id, i]));
  const bucket = (a: Action): Bucket => (a.dueDate && a.dueDate < today ? "Overdue" : a.dueDate && a.dueDate <= weekEnd ? "This week" : "Later");
  const rank: Record<Bucket, number> = { Overdue: 0, "This week": 1, Later: 2 };
  const open = hub.data.actions.filter((a) => a.status === "Open" && itemOf.has(a.itemId));
  const done = hub.data.actions.filter((a) => a.status === "Done" && itemOf.has(a.itemId)).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  const owners = [...new Set(open.map((a) => a.owner))];
  const shown = team ? open.filter((a) => a.owner === team) : open;
  const groups = [...new Set(shown.map((a) => a.owner))]
    .map((owner) => ({ owner, list: shown.filter((a) => a.owner === owner).sort((a, b) => rank[bucket(a)] - rank[bucket(b)] || (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9")) }))
    .sort((a, b) => b.list.filter((x) => bucket(x) === "Overdue").length - a.list.filter((x) => bucket(x) === "Overdue").length || a.owner.localeCompare(b.owner));
  const late = open.filter((a) => bucket(a) === "Overdue").length;

  const copy = async (a: Action) => {
    const item = itemOf.get(a.itemId)!;
    const ok = await copyText(followUpEmail(item, a));
    hub.notify(ok ? "Follow-up email copied to the clipboard" : "The browser blocked the clipboard. Try again from the item.", ok ? "ok" : "error");
  };

  const row = (a: Action, isDone = false) => {
    const item = itemOf.get(a.itemId)!;
    const b = bucket(a);
    return (
      <div key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 border-b border-line py-3 last:border-b-0 max-[760px]:grid-cols-[auto_minmax(0,1fr)]">
        <input type="checkbox" className="mt-1 h-[18px] w-[18px] accent-brand" checked={isDone} aria-label={`${isDone ? "Reopen" : "Mark as done"}: ${a.description}`} onChange={() => hub.run((r) => toggleAction(r, a), isDone ? "Action reopened" : "Action done")} />
        <div className="min-w-0">
          <div className={isDone ? "text-ink-3 line-through" : ""}>{a.description}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-ink-3">
            <button className="border-0 bg-transparent p-0 text-ink-2 underline decoration-line underline-offset-2 hover:text-brand" onClick={() => hub.openItem(item.id)}>#{item.ref} {item.shortTitle}</button>
            {isDone ? (
              <span>Done {a.doneAt ? fmtDate(a.doneAt, true) : ""}</span>
            ) : (
              <span className={b === "Overdue" ? "font-medium text-crit" : b === "This week" ? "text-ink" : ""}>
                {a.dueDate ? `${b === "Overdue" ? "Overdue since" : "Due"} ${fmtDate(a.dueDate, true)}` : "No due date"}
              </span>
            )}
          </div>
        </div>
        {!isDone && (
          <div className="flex flex-wrap items-center gap-1.5 max-[760px]:col-start-2">
            <button className="btn sm" title="Postpone by one week" onClick={() => hub.run((r) => postponeAction(r, a), "Action postponed by one week")}><CalendarClock {...ICON} />Postpone</button>
            <input type="date" className="inp sm !w-[140px]" aria-label="New due date" value={a.dueDate ?? ""} onChange={(e) => e.target.value && hub.run((r) => postponeAction(r, a, e.target.value))} />
            <button className="btn sm" onClick={() => copy(a)}><Copy {...ICON} />Copy follow-up</button>
            <button className="btn sm" onClick={() => hub.openItem(item.id)} aria-label={`Open item ${item.ref}`}><ExternalLink {...ICON} />Open</button>
          </div>
        )}
      </div>
    );
  };

  return (
    <main className="page">
      <header className="top">
        <div>
          <h1>Actions and follow-ups</h1>
          <p>{plural(open.length, "open action")}{late ? `, ${late} overdue` : ""}</p>
        </div>
        <div className="acts">
          {owners.length > 1 && (
            <select className="inp !w-auto" aria-label="Owner" value={team} onChange={(e) => setTeam(e.target.value)}>
              <option value="">All owners</option>
              {owners.sort().map((o) => <option key={o}>{o}</option>)}
            </select>
          )}
          <label className="flex items-center gap-2 text-[14px] text-ink-2"><input type="checkbox" className="h-4 w-4 accent-brand" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show completed</label>
        </div>
      </header>

      {hub.readOnly && <p className="foot">Actions always show live data, even while a past review is open.</p>}

      {!open.length && !showDone && (
        <EmptyState icon={<ListChecks {...ICON} />} title="No open action" body="Open an item and add the actions you expect from each owner. They are grouped here, with overdue ones first." />
      )}

      {groups.map((g) => {
        const overdue = g.list.filter((a) => bucket(a) === "Overdue").length;
        return (
          <section className="card" key={g.owner}>
            <div className="chead !mb-1">
              <h2>{g.owner}</h2>
              <p className="sub">{plural(g.list.length, "action")}{overdue ? <span className="font-medium text-crit">, {overdue} overdue</span> : null}</p>
            </div>
            {g.list.map((a) => row(a))}
          </section>
        );
      })}

      {showDone && (
        <section className="card">
          <div className="chead !mb-1"><h2>Completed</h2><p className="sub">{plural(done.length, "action")}</p></div>
          {done.map((a) => row(a, true))}
          {!done.length && <p className="text-ink-3">No completed action yet.</p>}
        </section>
      )}
    </main>
  );
}
