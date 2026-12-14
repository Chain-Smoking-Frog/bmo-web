import type { OwnerCheck } from "#shared/types";

/** The label a supervisor leaves a check under on an item whose work is done, for the reader alone to make. */
export const OWNER_CHECK_LABEL = "owner-check";

// How many checks one read lists: a handful wait at a time, and the newest come first.
const CHECKS_LIMIT = 100;

/** The checks left to the reader, the newest item first: every item's for the whole board, else the account's own. */
export async function readOwnerChecks(account: number | null): Promise<OwnerCheck[]> {
  const page = await jobCall(job().GET("/items", { params: { query: { label: OWNER_CHECK_LABEL, limit: CHECKS_LIMIT } } }));

  return page.items
    .filter((item) => account === null || itemOfAccount(item.labels, account))
    .flatMap((item) => {
      const check = item.labels[OWNER_CHECK_LABEL]?.trim() ?? "";

      return check === "" ? [] : [{ id: item.id, title: item.title, check }];
    })
    .sort((a, b) => b.id - a.id);
}

/** The checks left on these items marked done: each label taken off, every other label standing. Answers how many
 * items bmo-job changed, those it refused left out. */
export async function clearOwnerChecks(ids: number[]): Promise<number> {
  if (ids.length === 0) return 0;

  const { changed } = await jobCall(job().PATCH("/items", { body: { ids, labels: { [OWNER_CHECK_LABEL]: null } } }));

  return changed.length;
}
