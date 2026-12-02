import type { Action, Item } from "./types";
import { fmtDate } from "./util";

/** Follow-up email in English, ready to paste into the mail client. */
export function followUpEmail(item: Item, action?: Action): string {
  const to = action?.owner || item.accountable || item.leadTeam || "team";
  const expected = action?.description || item.executiveSummary || "Please share a status update.";
  const due = action?.dueDate ?? item.targetDate;
  const lines = [
    `Subject: Follow-up, #${item.ref} ${item.title}`,
    "",
    `Hello ${to},`,
    "",
    `I am following up on item #${item.ref}, "${item.title}"${item.clientScope === "Named clients" && item.clients.length ? ` (${item.clients.join(", ")})` : ""}.`,
    "",
    `Expected action: ${expected}`,
    `Due date: ${due ? fmtDate(due) : "to be confirmed, please propose a date"}`,
    `Owner: ${item.leadTeam}${item.accountable ? `, ${item.accountable}` : ""}`,
    `Priority: ${item.priority ?? "to be confirmed"}${item.attention ? `, ${item.attention.toLowerCase()}` : ""}`,
    "",
    "Could you please confirm the current status and the date by which this will be completed?",
    "",
    "Thank you,",
  ];
  return lines.join("\n");
}
