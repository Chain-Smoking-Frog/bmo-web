import type { Item } from "bmo-job-client";

// The label the console writes on an item it sets aside at the owner's word, valued with the moment of the hold it
// wrote it for. A label whose value is not the standing hold's moment belongs to an earlier hold, so a hold someone else
// takes later is never read as the owner's by the label an earlier one left.
export const HELD_BY_OWNER_LABEL = "held-by-owner";

export type HeldKind = "stop" | "follow" | "check" | null;

/**
 * What kind of hold a held item stands in, from the hold bmo-job keeps and the labels it carries. An item waiting on an
 * item that has not ended is `follow`, whoever held it: it starts by itself when that one ends. Otherwise a hold the
 * owner ordered is the owner's, `stop` where it was a stop and null for a plain hold: the console's own hold carries
 * the label above, a stop is told by the item's last note, and an item with no hold on record is an earlier hold.
 * Every other hold, taken by a supervisor or the agency, is `check`.
 */
export function heldKindOf(item: Pick<Item, "hold" | "labels">, stopped: boolean): HeldKind {
  const hold = item.hold;

  if ((hold?.waitsFor ?? []).some((wait) => wait.outcome === null)) return "follow";
  if (stopped) return "stop";

  return hold === null || item.labels[HELD_BY_OWNER_LABEL] === String(hold.at) ? null : "check";
}

/** Whether a held item stands among the queue's items rather than the holds the owner has to say again. */
export const heldWaitsItself = (kind: HeldKind): kind is "follow" | "check" => kind === "follow" || kind === "check";
