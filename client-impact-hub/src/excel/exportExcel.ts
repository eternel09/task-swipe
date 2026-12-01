import * as XLSX from "xlsx";
import { ownerLabel } from "../domain/metrics";
import type { DataSet, Item } from "../domain/types";
import { dayOf } from "../domain/util";

const clientImpact = (i: Item) => (i.clientScope === "Named clients" ? i.clients.join(", ") : ["Multiple clients", ...i.segments].join(" "));

/**
 * Excel export. The first sheet keeps the Executive Tracker layout (so it can be re-imported),
 * followed by the hub's extra fields, the full journal, the actions and the list of reviews.
 */
export function buildWorkbook(data: DataSet): XLSX.WorkBook {
  const last = (itemId: string, kind: string) =>
    data.journal
      .filter((j) => j.itemId === itemId && j.kind === kind)
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.text ?? "";
  const items = [...data.items].sort((a, b) => a.ref - b.ref);
  const tracker = items.map((i) => ({
    ID: i.ref,
    Source: i.domain,
    Priority: i.priority ?? "",
    Issue: i.title,
    "Client Impact": clientImpact(i),
    "Impact Type": i.impactNature ?? "",
    "Region / Segment": [i.region, ...i.segments].filter(Boolean).join("/"),
    Owner: ownerLabel(i),
    Status: i.status,
    "Management Attention": i.attention ?? "",
    "Decision / Next Action": i.executiveSummary,
    "Target Date": i.targetDate ? dayOf(i.targetDate) : "TBD",
    "IT / Business Comments": last(i.id, "IT comment"),
    "Detailed Action": last(i.id, "Action note"),
    "Enhancement Requested": i.request,
    Type: i.type,
    Stage: i.stage,
    Product: i.product ?? "",
    Accountable: i.accountable ?? "",
    "Short Title": i.shortTitle,
    "ExCo Ask": i.excoAsk ?? "",
    "CR References": i.crRefs.join(", "),
    "Opened Date": i.openedDate ? dayOf(i.openedDate) : "",
    "Closed Date": i.closedAt ? dayOf(i.closedAt) : "",
    "Hold Reason": i.holdReason ?? "",
  }));
  const refOf = new Map(data.items.map((i) => [i.id, i]));
  const journal = [...data.journal]
    .sort((a, b) => (refOf.get(a.itemId)?.ref ?? 0) - (refOf.get(b.itemId)?.ref ?? 0) || a.date.localeCompare(b.date))
    .map((j) => ({ "Item ID": refOf.get(j.itemId)?.ref ?? "", Item: refOf.get(j.itemId)?.title ?? "", Date: dayOf(j.date), Kind: j.kind, Author: j.author ?? "", Text: j.text }));
  const actions = data.actions.map((a) => ({
    "Item ID": refOf.get(a.itemId)?.ref ?? "",
    Item: refOf.get(a.itemId)?.title ?? "",
    Action: a.description,
    Owner: a.owner,
    "Due Date": a.dueDate ? dayOf(a.dueDate) : "",
    Status: a.status,
    "Done Date": a.doneAt ? dayOf(a.doneAt) : "",
  }));
  const reviews = [...data.reviews]
    .sort((a, b) => a.asOf.localeCompare(b.asOf))
    .map((r) => ({
      "As Of": dayOf(r.asOf),
      Title: r.title,
      Presenter: r.presenter ?? "",
      "Open Items": r.snapshot.filter((i) => i.status !== "Closed").length,
      "Management Actions": r.managementActions.map((m, n) => `${n + 1}. ${m}`).join("\n"),
    }));

  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: Record<string, unknown>[], widths: number[]) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{}]);
    ws["!cols"] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add("EXECUTIVE TRACKER", tracker, [6, 22, 10, 44, 26, 16, 14, 22, 12, 20, 50, 12, 50, 50, 50, 14, 20, 20, 20, 30, 40, 16, 12, 12, 24]);
  add("Journal", journal, [8, 40, 12, 14, 14, 90]);
  add("Actions", actions, [8, 40, 60, 20, 12, 10, 12]);
  add("Reviews", reviews, [12, 30, 20, 10, 90]);
  return wb;
}

export function workbookBytes(data: DataSet): Uint8Array<ArrayBuffer> {
  return new Uint8Array(XLSX.write(buildWorkbook(data), { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}
