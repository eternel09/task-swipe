import { useRef, useState } from "react";
import type { WorkBook } from "xlsx";
import { Check, Download, FileSpreadsheet, HardDriveDownload, HardDriveUpload, ImageUp, Pencil, Plus, Sparkles, Trash2, Upload, X } from "lucide-react";
import { makeBackup, parseBackup } from "../data/backup";
import { buildDemo } from "../domain/demo";
import { addRefValue, refUsage, removePerson, removeRefValue, renameRefValue, savePerson } from "../domain/ops";
import { emptyDataSet, type RefListKey } from "../domain/types";
import { isoDay, plural } from "../domain/util";
import { workbookBytes } from "../excel/exportExcel";
import { detectSheets, readWorkbook, type SheetInfo } from "../excel/importExcel";
import { useHub } from "../state/store";
import { downloadFile, Field, ICON, Logo, Select } from "../ui/kit";
import { ImportPreview } from "./ImportPreview";

const LISTS: { key: RefListKey | "people"; label: string; help: string }[] = [
  { key: "domains", label: "Domains", help: "Business domains of the portfolio." },
  { key: "products", label: "Products", help: "Products and channels items relate to." },
  { key: "teams", label: "Teams", help: "Teams that lead or are involved in items." },
  { key: "people", label: "People", help: "Named persons who can be accountable or own actions." },
  { key: "clients", label: "Clients", help: "Clients that can be named on an item." },
  { key: "segments", label: "Segments", help: "Client segments, such as Corporate, PSI or SME." },
  { key: "regions", label: "Regions", help: "Regions, such as ALL or HO." },
  { key: "provinces", label: "Provinces", help: "Provinces a contract can be attached to." },
  { key: "contractStatuses", label: "Contract statuses", help: "Statuses a contract can take." },
];

function RefRow({ value, usage, onRename, onDelete }: { value: string; usage: number; onRename: (v: string) => Promise<unknown>; onDelete: () => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const save = async () => {
    if (edit !== null && edit.trim() && edit !== value) await onRename(edit);
    setEdit(null);
  };
  return (
    <div className="flex items-center gap-2 border-b border-line py-2 text-[14px] last:border-b-0">
      {edit === null ? (
        <>
          <span className="min-w-0 flex-1 truncate">{value}</span>
          <span className="num whitespace-nowrap text-[12.5px] text-ink-3">{usage ? plural(usage, "record") : "Not used"}</span>
          <button className="iconbtn !h-7 !w-7" onClick={() => setEdit(value)} aria-label={`Rename ${value}`}><Pencil {...ICON} /></button>
          <button className="iconbtn !h-7 !w-7" onClick={onDelete} aria-label={`Delete ${value}`}><Trash2 {...ICON} /></button>
        </>
      ) : (
        <>
          <input className="inp sm flex-1" value={edit} autoFocus aria-label={`New name for ${value}`} onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEdit(null); }} />
          <button className="iconbtn !h-7 !w-7" onClick={save} aria-label="Save name"><Check {...ICON} /></button>
          <button className="iconbtn !h-7 !w-7" onClick={() => setEdit(null)} aria-label="Cancel"><X {...ICON} /></button>
        </>
      )}
    </div>
  );
}

function Referentials() {
  const hub = useHub();
  const { refs, items, contracts } = hub.data;
  const [tab, setTab] = useState<RefListKey | "people">("teams");
  const [value, setValue] = useState("");
  const [team, setTeam] = useState("");
  const meta = LISTS.find((l) => l.key === tab)!;

  const add = async () => {
    if (!value.trim()) return;
    if (tab === "people") {
      if (!team) return hub.notify("Choose the person's team.", "error");
      await hub.run((r) => savePerson(r, { name: value, team }));
    } else {
      const before = refs[tab].length;
      const canon = await hub.run((r) => addRefValue(r, tab, value));
      if (canon && before === (await hub.repo.loadAll()).refs[tab].length) hub.notify(`"${canon}" already exists in this list. No duplicate was created.`);
    }
    setValue("");
  };

  return (
    <section className="card">
      <div className="chead"><h2>Referentials</h2><p className="sub">The lists behind every dropdown. Renaming a value updates all items.</p></div>
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Referential lists">
        {LISTS.map((l) => (
          <button key={l.key} role="tab" aria-selected={tab === l.key} aria-pressed={tab === l.key} className="chip" onClick={() => { setTab(l.key); setValue(""); }}>
            {l.label}<span className="num text-ink-3">{l.key === "people" ? refs.people.length : refs[l.key].length}</span>
          </button>
        ))}
      </div>
      <p className="mb-2 text-[13px] text-ink-3">{meta.help}</p>
      <div className="mb-2 flex flex-wrap gap-2">
        <input className="inp !w-auto min-w-[220px] flex-1" placeholder={tab === "people" ? "Full name" : `New value for ${meta.label.toLowerCase()}`} aria-label={`New value for ${meta.label}`} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        {tab === "people" && <Select className="!w-[200px]" aria-label="Team" value={team} onChange={setTeam} options={refs.teams} placeholder="Team" />}
        <button className="btn" onClick={add} disabled={!value.trim()}><Plus {...ICON} />Add</button>
      </div>
      <div>
        {tab === "people"
          ? refs.people.map((p) => (
              <div key={p.name} className="flex items-center gap-2 border-b border-line py-2 text-[14px] last:border-b-0">
                <PersonRow name={p.name} team={p.team} />
              </div>
            ))
          : refs[tab].map((v) => (
              <RefRow key={v} value={v} usage={refUsage(items, tab, v, contracts)}
                onRename={(nv) => hub.run((r) => renameRefValue(r, tab, v, nv), "Renamed everywhere")}
                onDelete={() => hub.run((r) => removeRefValue(r, tab, v), `"${v}" deleted`)} />
            ))}
        {(tab === "people" ? !refs.people.length : !refs[tab].length) && <p className="py-3 text-[14px] text-ink-3">This list is empty. Add the first value above.</p>}
      </div>
    </section>
  );
}

function PersonRow({ name, team }: { name: string; team: string }) {
  const hub = useHub();
  const [edit, setEdit] = useState<{ name: string; team: string } | null>(null);
  const n = hub.data.items.filter((i) => i.accountable === name).length;
  if (!edit)
    return (
      <>
        <span className="min-w-0 flex-1 truncate">{name}<span className="text-ink-3">, {team}</span></span>
        <span className="num whitespace-nowrap text-[12.5px] text-ink-3">{n ? `Accountable for ${n}` : "Not used"}</span>
        <button className="iconbtn !h-7 !w-7" onClick={() => setEdit({ name, team })} aria-label={`Edit ${name}`}><Pencil {...ICON} /></button>
        <button className="iconbtn !h-7 !w-7" onClick={() => hub.run((r) => removePerson(r, name), `${name} deleted`)} aria-label={`Delete ${name}`}><Trash2 {...ICON} /></button>
      </>
    );
  const save = async () => { await hub.run((r) => savePerson(r, edit, name), "Saved"); setEdit(null); };
  return (
    <>
      <input className="inp sm flex-1" value={edit.name} autoFocus aria-label="Name" onChange={(e) => setEdit({ ...edit, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && save()} />
      <Select className="sm !w-[170px]" aria-label="Team" value={edit.team} onChange={(v) => setEdit({ ...edit, team: v })} options={hub.data.refs.teams} />
      <button className="iconbtn !h-7 !w-7" onClick={save} aria-label="Save"><Check {...ICON} /></button>
      <button className="iconbtn !h-7 !w-7" onClick={() => setEdit(null)} aria-label="Cancel"><X {...ICON} /></button>
    </>
  );
}

export function SettingsScreen() {
  const hub = useHub();
  const { settings } = hub.data;
  const [over, setOver] = useState(false);
  const [imp, setImp] = useState<{ wb: WorkBook; sheets: SheetInfo[]; name: string } | null>(null);
  const xlsInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const save = (patch: Partial<typeof settings>, msg?: string) => hub.run((r) => r.saveSettings({ ...settings, ...patch }), msg);
  const counts = `${plural(hub.data.items.length, "item")}, ${plural(hub.data.reviews.length, "review")}`;

  const openExcel = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) return hub.notify(`"${file.name}" is not an Excel file. Drop the tracker as .xlsx, .xlsm or .xls.`, "error");
    try {
      const wb = readWorkbook(await file.arrayBuffer());
      const sheets = detectSheets(wb);
      if (!sheets.some((s) => s.format)) {
        return hub.notify(`No tracker sheet was found in "${file.name}". The hub reads a sheet with "ID" and "Issue" headers on line 1 (Executive Tracker), or sheets with an "SN" header row. Check the headers and try again.`, "error");
      }
      setImp({ wb, sheets, name: file.name });
    } catch (e) {
      hub.notify(e instanceof Error ? e.message : "The file could not be read.", "error");
    }
  };

  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = parseBackup(await file.text());
      const yes = await hub.confirm({ title: "Restore this backup?", body: `The backup holds ${plural(data.items.length, "item")} and ${plural(data.reviews.length, "review")}. It replaces everything currently in the hub (${counts}).`, action: "Restore backup" });
      if (!yes) return;
      hub.setViewedId(null);
      await hub.run((r) => r.replaceAll(data), "Backup restored");
    } catch (e) {
      hub.notify(e instanceof Error ? e.message : "The backup could not be read.", "error");
    }
  };

  const setLogo = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return hub.notify("Choose an image file (PNG, JPG or SVG) for the logo.", "error");
    if (file.size > 600_000) return hub.notify("This image is larger than 600 kB. Export a smaller version of the logo and try again.", "error");
    const reader = new FileReader();
    reader.onload = () => save({ logo: String(reader.result) }, "Logo saved");
    reader.onerror = () => hub.notify("The image could not be read. Try another file.", "error");
    reader.readAsDataURL(file);
  };

  const loadDemo = async () => {
    if (hub.data.items.length && !(await hub.confirm({ title: "Load demo data?", body: `Demo data replaces everything currently in the hub (${counts}). Export a backup first if you want to keep it.`, action: "Load demo data" }))) return;
    hub.setViewedId(null);
    await hub.run((r) => r.replaceAll(buildDemo()), "Demo data loaded");
  };
  const erase = async () => {
    if (!(await hub.confirm({ title: "Erase all data?", body: `This deletes ${counts}, the journal, actions, referentials and settings ${hub.shared ? "from the shared database, for every user" : "from this browser"}. It cannot be undone without a backup.`, action: "Erase everything" }))) return;
    hub.setViewedId(null);
    await hub.run((r) => r.replaceAll(emptyDataSet()), "All data erased");
  };

  return (
    <main className="page">
      <header className="top">
        <div>
          <h1>Settings</h1>
          <p>{hub.shared ? "Data is stored on your organisation's server and shared by everyone who signs in." : "Everything stays in this browser, on this computer. Nothing is sent anywhere."}</p>
        </div>
      </header>

      <div className="g2b">
        <section className="card">
          <div className="chead"><h2>Import Excel tracker</h2></div>
          <div
            className={`grid place-items-center rounded-card border-2 border-dashed px-6 py-9 text-center transition-colors ${over ? "border-brand bg-brand-soft" : "border-line bg-surface-2"}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); openExcel(e.dataTransfer.files[0]); }}>
            <FileSpreadsheet {...ICON} size={30} className="mb-2 text-brand" />
            <p className="font-medium">Drop your tracker here</p>
            <p className="mb-3 text-[13.5px] text-ink-2">Executive Tracker or domain sheets. You will see a preview before anything is saved.</p>
            <button className="btn" onClick={() => xlsInput.current?.click()}><Upload {...ICON} />Choose a file</button>
            <input ref={xlsInput} type="file" accept=".xlsx,.xlsm,.xls" hidden onChange={(e) => { openExcel(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
        </section>

        <section className="card">
          <div className="chead"><h2>Export, backup and restore</h2><p className="sub">{counts}</p></div>
          <div className="flex flex-col gap-3">
            {[
              { icon: <Download {...ICON} />, label: "Export to Excel", help: "Items, journal, actions and reviews in one workbook.", on: () => downloadFile(`client-impact-hub-${isoDay()}.xlsx`, workbookBytes(hub.data), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") },
              { icon: <HardDriveDownload {...ICON} />, label: "Back up to JSON", help: "A complete copy, to keep in a safe folder.", on: () => downloadFile(`client-impact-hub-backup-${isoDay()}.json`, makeBackup(hub.data), "application/json") },
              { icon: <HardDriveUpload {...ICON} />, label: "Restore from JSON", help: "Replaces everything with a backup file.", on: () => jsonInput.current?.click() },
              { icon: <Sparkles {...ICON} />, label: "Load demo data", help: "A fictional cash management portfolio with past reviews.", on: loadDemo },
            ].map((a) => (
              <div key={a.label} className="flex flex-wrap items-center gap-3">
                <button className="btn min-w-[190px] !justify-start" onClick={a.on}>{a.icon}{a.label}</button>
                <span className="text-[13.5px] text-ink-2">{a.help}</span>
              </div>
            ))}
            <input ref={jsonInput} type="file" accept=".json,application/json" hidden onChange={(e) => { restore(e.target.files?.[0]); e.target.value = ""; }} />
            <div className="mt-1 flex flex-wrap items-center gap-3 border-t border-line pt-3">
              <button className="btn danger min-w-[190px] !justify-start" onClick={erase}><Trash2 {...ICON} />Erase all data</button>
              <span className="text-[13.5px] text-ink-2">{hub.shared ? "Removes everything from the shared database, for everyone." : "Removes everything from this browser."}</span>
            </div>
          </div>
        </section>
      </div>

      <div className="g2b">
        <section className="card">
          <div className="chead"><h2>Identity</h2></div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 max-[640px]:grid-cols-1">
            <Field label="Bank name" hint="Shown when there is no logo, and in slide footers."><input className="inp" defaultValue={settings.bankName} key={settings.bankName} onBlur={(e) => e.target.value !== settings.bankName && save({ bankName: e.target.value.trim() }, "Saved")} /></Field>
            <div>
              <span className="lbl">Logo</span>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-lg border border-line bg-surface px-2.5 py-1.5"><Logo logo={settings.logo} name={settings.bankName} height={30} /></span>
                <button className="btn sm" onClick={() => logoInput.current?.click()}><ImageUp {...ICON} />{settings.logo ? "Replace" : "Upload"}</button>
                {settings.logo && <button className="btn sm" onClick={() => save({ logo: undefined }, "Logo removed")}>Remove</button>}
                <input ref={logoInput} type="file" accept="image/*" hidden onChange={(e) => { setLogo(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
            </div>
            <Field label="Your role"><input className="inp" defaultValue={settings.roleLabel} key={settings.roleLabel} onBlur={(e) => e.target.value !== settings.roleLabel && save({ roleLabel: e.target.value.trim() }, "Saved")} /></Field>
            <Field label="Department"><input className="inp" defaultValue={settings.roleSubLabel} key={settings.roleSubLabel} onBlur={(e) => e.target.value !== settings.roleSubLabel && save({ roleSubLabel: e.target.value.trim() }, "Saved")} /></Field>
          </div>
        </section>
        <section className="card">
          <div className="chead"><h2>Alerts</h2></div>
          <Field label="Stale threshold, in days" hint="An open item with no journal entry for longer than this is flagged Stale." className="max-w-[280px]">
            <input className="inp num" type="number" min={1} max={365} defaultValue={settings.staleDays} key={settings.staleDays}
              onBlur={(e) => { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= 365) { if (n !== settings.staleDays) save({ staleDays: n }, "Threshold saved"); } else { hub.notify("Enter a number of days between 1 and 365.", "error"); e.target.value = String(settings.staleDays); } }} />
          </Field>
        </section>
      </div>

      <Referentials />
      <p className="foot">{hub.shared ? "Data is stored in the shared database on the server. Changes made by colleagues appear within 20 seconds. Export a JSON backup regularly." : "Client Impact Hub works offline. Data is stored in this browser's local database: export a JSON backup regularly, and before clearing browser data."}</p>

      {imp && <ImportPreview wb={imp.wb} sheets={imp.sheets} fileName={imp.name} onClose={() => setImp(null)} />}
    </main>
  );
}
