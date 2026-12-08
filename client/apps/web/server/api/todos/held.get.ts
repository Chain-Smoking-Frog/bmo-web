import type { HeldItem } from "#shared/types";

// The held items, each with why it is held and what it waits for, for the side panel's notices tab (docs/web.md, 「The
// side panel」): every item for the whole board, a member's own items for a member.
export default defineEventHandler(async (event): Promise<HeldItem[]> => {
  await requireUserSession(event);

  return await readHeldItems(todoAccountOf(event));
});
