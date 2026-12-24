import { readOwnPinnedRooms } from "../utils/pinned-rooms";

import type { PinnedRooms } from "#shared/types";

// The rooms the logged-in account pinned for itself, first to last, each under the number it has now.
export default defineEventHandler(async (event): Promise<PinnedRooms> => {
  const signed = await signedInUser(event);

  return { rooms: await readOwnPinnedRooms(event, signed.name) };
});
