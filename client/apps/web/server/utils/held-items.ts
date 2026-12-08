import type { HeldItem } from "#shared/types";

// How many held items one read lists: a handful stand held at a time, and the newest come first.
const HELD_LIMIT = 100;

/** The held items, the newest first, each with why it is held and what its hold waits for (docs/web.md, 「The side
 * panel」): every item for the whole board, else the account's own. */
export async function readHeldItems(account: number | null): Promise<HeldItem[]> {
  const page = await jobCall(job().GET("/items", { params: { query: { state: "held", limit: HELD_LIMIT } } }));

  return page.items
    .filter((item) => account === null || itemOfAccount(item.labels, account))
    .map((item) => ({
      id: item.id,
      title: item.title,
      reason: item.hold?.reason.trim() ?? "",
      waits: (item.hold?.waitsFor ?? []).map((wait) => ({ item: wait.item, until: wait.until, outcome: wait.outcome ?? null }))
    }))
    .sort((a, b) => b.id - a.id);
}
