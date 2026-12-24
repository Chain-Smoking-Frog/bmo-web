import { ownPinnedRooms } from "../utils/pinned-rooms";

import type { PinnedRooms } from "#shared/types";

// The rooms the logged-in account pinned for itself, first to last.
export default defineEventHandler(async (event): Promise<PinnedRooms> => {
  const signed = await signedInUser(event);

  return { rooms: await ownPinnedRooms(signed.name) };
});
