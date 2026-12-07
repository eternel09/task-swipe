import { useMemo, useState } from "react";
import type { WorkBook } from "xlsx";
import { buildPreview, commitImport, defaultSheets, importableRows, type SheetInfo } from "../excel/importExcel";
import type { RefListKey } from "../domain/types";
import { isoDay, plural } from "../domain/util";
import { go } from "../state/router";
import { useHub } from "../state/store";
import { AttentionPill, Field, Modal, Pill, PriorityPill } from "../ui/kit";

const REF_LABEL: Record<RefListKey, string> = { provinces: "provinces", contractStatuses: "contract statuses", domains: "domains", products: "products", teams: "teams", clients: "clients", segments: "segments", regions: "regions" };

export function ImportPreview({ wb, sheets, fileName, onClose }: { wb: WorkBook; sheets: SheetInfo[]; fileName: string; onClose: () => void }) {
  const hub = useHub();
  const [selected, setSelected] = useState(() => defaultSheets(sheets));
  const [asOf, setAsOf] = useState(isoDay());
  const [mode, setMode] = useState<"merge" | "replace">(hub.data.items.length ? "merge" : "replace");
  const [busy, setBusy] = useState(false);
  const preview = useMemo(() => buildPreview(wb, { sheets: selected, asOf, mode, existing: hub.data }), [wb, selected, asOf, mode, hub.data]);
  const ok = importableRows(preview);
  const skipped = preview.rows.length - ok.length;
  const normCount = ok.reduce((n, r) => n + r.normalizations.length, 0);
  const newRefs = (Object.keys(preview.newRefs) as RefListKey[]).filter((k) => preview.newRefs[k].length);

  const confirm = async () => {
    if (mode === "replace" && hub.data.items.length) {
      const yes = await hub.confirm({
        title: `Replace the ${plural(hub.data.items.length, "current item")}?`,
        body: "Current items, their journal and their actions are deleted and replaced by the file. Saved reviews and settings are kept. Export a JSON backup first if you are not sure.",
        action: "Replace everything",
      });
      if (!yes) return;
    }
    setBusy(true);
    const n = await hub.run((r) => commitImport(r, preview));
    setBusy(false);
    if (n === undefined) return;
    hub.notify(`${plural(n, "item")} imported from ${fileName}`);
    onClose();
    go("portfolio");
  };

  return (
    <Modal title={`Import preview, ${fileName}`} onClose={onClose} width={1240} footer={<>
      <span className="mr-auto self-center text-[14px] text-ink-2">
        {plural(ok.length, "item")} will be imported{skipped ? `, ${skipped} skipped` : ""}{preview.ignoredLines ? `, ${plural(preview.ignoredLines, "empty line")} ignored` : ""}.
      </span>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!ok.length || busy} onClick={confirm}>{mode === "merge" ? `Merge ${plural(ok.length, "item")}` : `Replace with ${plural(ok.length, "item")}`}</button>
    </>}>
      <div className="mb-4 grid grid-cols-[minmax(0,1.4fr)_200px_minmax(0,1fr)] gap-4 max-[900px]:grid-cols-1">
        <div>
          <span className="lbl">Sheets to import</span>
          <div className="flex flex-wrap gap-1.5">
            {sheets.map((s) => (
              <button key={s.name} className="chip" disabled={!s.format} aria-pressed={selected.includes(s.name)} title={s.format ? undefined : "Not a tracker sheet: no ID / Issue header and no SN header found"}
                onClick={() => setSelected(selected.includes(s.name) ? selected.filter((x) => x !== s.name) : sheets.map((x) => x.name).filter((x) => selected.includes(x) || x === s.name))}>
                {s.name}{s.format ? `, ${plural(s.rows, "item")}` : ", not recognised"}
              </button>
            ))}
          </div>
        </div>
        <Field label="Review date of the file" hint="Imported comments are dated with it."><input type="date" className="inp" value={asOf} max={isoDay()} onChange={(e) => setAsOf(e.target.value || isoDay())} /></Field>
        <div>
          <span className="lbl">How to import</span>
          <div className="seg self-start" role="group" aria-label="Import mode">
            <button aria-pressed={mode === "merge"} onClick={() => setMode("merge")}>Merge</button>
            <button aria-pressed={mode === "replace"} onClick={() => setMode("replace")}>Replace</button>
          </div>
          <p className="mt-1 text-[12.5px] text-ink-3">{mode === "merge" ? "Adds new items. Lines already in the hub (same ID and title) are skipped." : "Deletes the current items, then imports the file."}</p>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-[13px]">
        <Pill tone="neutral" plain>{plural(normCount, "value")} normalised</Pill>
        <Pill tone="gold" plain>{ok.filter((r) => r.missing.length).length} with missing fields</Pill>
        <Pill tone="neutral" plain>{ok.filter((r) => r.suggested.length).length} with suggestions to confirm</Pill>
        {skipped > 0 && <Pill tone="crit" plain>{skipped} skipped</Pill>}
        {newRefs.map((k) => <Pill key={k} tone="brand" plain title={preview.newRefs[k].join(", ")}>{preview.newRefs[k].length} new {REF_LABEL[k]}</Pill>)}
      </div>
      {preview.warnings.length > 0 && <p className="warn mb-3 text-[13px] !font-normal">{preview.warnings.join(" ")}</p>}

      {!preview.rows.length ? (
        <p className="py-8 text-center text-ink-3">Select at least one recognised sheet. A tracker sheet has either "ID" and "Issue" headers on line 1, or an "SN" header row.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="pri">
            <thead><tr><th>ID</th><th>Issue</th><th>Classification</th><th>Owner, clients</th><th>Normalised values</th><th>Missing</th></tr></thead>
            <tbody>
              {preview.rows.map((r, n) => (
                <tr key={n} className={r.skipReason ? "opacity-60" : ""}>
                  <td className="num whitespace-nowrap text-ink-3">#{r.item.ref}<span className="block text-[11.5px]">line {r.line}</span></td>
                  <td className="t max-w-[280px]">
                    <b>{r.item.title}</b>
                    <span>{r.item.domain}{selected.length > 1 ? `, sheet ${r.sheet}` : ""}</span>
                    {r.skipReason && <span className="mt-1 block font-medium !text-crit">Skipped: {r.skipReason}</span>}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1"><PriorityPill p={r.item.priority} /><AttentionPill a={r.item.attention} short /></div>
                    <div className="mt-1.5 text-[13px] text-ink-2">{r.item.type}{r.suggested.includes("type") && <span className="sug">suggested</span>}</div>
                    <div className="text-[13px] text-ink-2">{r.item.product ?? "No product"}{r.suggested.includes("product") && <span className="sug">suggested</span>}</div>
                  </td>
                  <td className="text-[13px] text-ink-2">
                    {r.item.involvedTeams.join(" / ") || <span className="warn">No owner</span>}
                    <span className="block text-ink-3">{r.item.clientScope === "Named clients" ? r.item.clients.join(", ") : "Multiple clients"}{r.item.segments.length ? `, ${r.item.segments.join(", ")}` : ""}{r.item.region ? `, ${r.item.region}` : ""}</span>
                    <span className="block text-ink-3">{plural(r.journal.length, "comment")}{r.item.crRefs.length ? `, ${r.item.crRefs.join(", ")}` : ""}</span>
                  </td>
                  <td className="text-[12.5px]">
                    {r.normalizations.map((x, i) => (
                      <div key={i} className="mb-0.5"><span className="text-ink-3">{x.field}: </span><span className="text-ink-2 line-through decoration-ink-3">{x.before}</span> → <span className="font-medium">{x.after}</span></div>
                    ))}
                    {!r.normalizations.length && <span className="text-ink-3">None needed</span>}
                  </td>
                  <td className="text-[12.5px]">{r.missing.length ? <span className="warn !font-normal">{r.missing.join(", ")}</span> : <span className="text-ink-3">Complete</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
