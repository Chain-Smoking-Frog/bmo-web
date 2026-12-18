import { heldKindOf, heldWaitsItself } from "./todo-hold";
import { stopsAmong } from "./todos";

import type { HeldItem } from "#shared/types";

// How many held items one read lists: a handful stand held at a time, and the newest come first.
const HELD_LIMIT = 100;

/** The held items, the newest first, each with why it is held, what its hold waits for and which kind of hold it is
 * (docs/web.md, 「The side panel」): every item for the whole board, else the account's own. */
export async function readHeldItems(account: number | null): Promise<HeldItem[]> {
  const page = await jobCall(job().GET("/items", { params: { query: { state: "held", limit: HELD_LIMIT } } }));

  const own = page.items.filter((item) => account === null || itemOfAccount(item.labels, account));
  // The owner's stop is the one thing no label says, so only a hold that would else be a check is asked of its notes.
  const stops = await stopsAmong(own.filter((item) => heldKindOf(item, false) === "check"));

  return own
    .map((item) => {
      const kind = heldKindOf(item, stops.get(item.id) ?? false);

      return {
        id: item.id,
        title: item.title,
        reason: item.hold?.reason.trim() ?? "",
        kind: heldWaitsItself(kind) ? kind : null,
        waits: (item.hold?.waitsFor ?? []).map((wait) => ({ item: wait.item, until: wait.until, outcome: wait.outcome ?? null }))
      };
    })
    .sort((a, b) => b.id - a.id);
}
