import { useState } from "react";
import { Plus } from "lucide-react";
import { ICON, Select } from "./kit";

/** Multi-selection among referential values, shown as toggle chips. Optional "add" goes through the referential. */
export function MultiPick({ options, value, onChange, onAdd, label, locked = [] }: {
  options: string[]; value: string[]; onChange: (v: string[]) => void; onAdd?: (v: string) => Promise<string | undefined>; label: string; locked?: string[];
}) {
  const all = [...options, ...value.filter((v) => !options.includes(v))];
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      {all.map((o) => {
        const on = value.includes(o);
        return (
          <button type="button" key={o} className="chip" aria-pressed={on} disabled={locked.includes(o)} onClick={() => onChange(on ? value.filter((v) => v !== o) : [...value, o])}>
            {o}
          </button>
        );
      })}
      {!all.length && !onAdd && <span className="text-[13px] text-ink-3">No value in this list yet. Add some in Settings.</span>}
      {onAdd && <AddValue label={label} onAdd={async (v) => { const c = await onAdd(v); if (c && !value.includes(c)) onChange([...value, c]); }} />}
    </div>
  );
}

export function AddValue({ onAdd, label }: { onAdd: (v: string) => Promise<void>; label: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const submit = async () => {
    if (!v.trim()) return;
    await onAdd(v);
    setV("");
    setOpen(false);
  };
  if (!open)
    return (
      <button type="button" className="chip border-dashed" onClick={() => setOpen(true)} aria-label={`Add a new value to ${label}`}>
        <Plus {...ICON} size={13} />New
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1.5">
      <input className="inp sm !w-[170px]" autoFocus value={v} aria-label={`New value for ${label}`} placeholder="New value" onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } }} />
      <button type="button" className="btn sm" onClick={submit}>Add</button>
      <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>Cancel</button>
    </span>
  );
}

/** Single selection in a referential, with an optional controlled way to add a value (deduplicated). */
export function RefSelect({ value, onChange, options, onAdd, label, placeholder = "Not set", bad }: {
  value: string; onChange: (v: string) => void; options: string[]; onAdd?: (v: string) => Promise<string | undefined>; label: string; placeholder?: string; bad?: boolean;
}) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Select className="!w-auto min-w-[200px] flex-1" aria-label={label} value={value} onChange={onChange} options={options} placeholder={placeholder} bad={bad} />
      {onAdd && <AddValue label={label} onAdd={async (v) => { const c = await onAdd(v); if (c) onChange(c); }} />}
    </span>
  );
}
