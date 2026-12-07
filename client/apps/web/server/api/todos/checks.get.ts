import type { OwnerCheck } from "#shared/types";

// The checks left to the reader on items whose work is done, for the side panel's notices tab (docs/web.md, 「The side
// panel」): every item's for the whole board, a member's own items' for a member.
export default defineEventHandler(async (event): Promise<OwnerCheck[]> => {
  await requireUserSession(event);

  return await readOwnerChecks(todoAccountOf(event));
});
