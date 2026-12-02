import type { Item, ItemType, Status } from "./types";

export const STAGES: Record<ItemType, readonly string[]> = {
  "Client case": ["Opened", "Under analysis", "Waiting on client", "Waiting internal", "Resolved", "Closed"],
  Problem: ["Identified", "Root-cause analysis", "Fix in progress", "Regression testing", "Under observation", "Closed"],
  Enhancement: ["Need expressed", "CR drafting", "CR approved", "Development", "UAT", "Go-live", "Closed"],
  Project: ["Scoping", "In progress", "Delivered", "Closed"],
};

export const firstStage = (type: ItemType): string => STAGES[type][0];

export const isValidStage = (type: ItemType, stage: string): boolean => STAGES[type].includes(stage);

/** ExCo status deduced from the detailed stage. */
export function statusForStage(type: ItemType, stage: string): Status {
  if (stage === "Closed") return "Closed";
  if (stage.startsWith("Waiting")) return "On hold";
  if (stage === firstStage(type)) return "Open";
  return "In progress";
}

/** Status of an item: a manual hold wins over the stage, except once closed. */
export function deriveStatus(item: Pick<Item, "type" | "stage" | "holdReason">): Status {
  const s = statusForStage(item.type, item.stage);
  if (s !== "Closed" && item.holdReason) return "On hold";
  return s;
}

export const isOpen = (item: Pick<Item, "status">): boolean => item.status !== "Closed";

/** When the type changes, keep the stage if it exists in the new type, otherwise restart. */
export function stageForType(type: ItemType, currentStage: string | undefined): string {
  return currentStage && isValidStage(type, currentStage) ? currentStage : firstStage(type);
}
