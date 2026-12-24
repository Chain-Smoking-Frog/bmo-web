import { PINNED_ROOMS_MOST, readPinnedRooms } from "#shared/pinned-rooms";
import { wording } from "#shared/wording";

import { saveOwnPinnedRooms } from "../utils/pinned-rooms";

import type { PinnedRooms } from "#shared/types";

// The logged-in account's own pinned rooms, written whole, first to last. A room named twice stands once, where it
// was first named; an order past the ceiling is refused rather than cut, so nobody is told an order was kept that
// was not.
export default defineEventHandler(async (event): Promise<PinnedRooms> => {
  const signed = await signedInUser(event);
  const body = (await readBody(event)) as { rooms?: unknown } | null;
  const named = body?.rooms;

  if (!Array.isArray(named) || !named.every((room) => Number.isSafeInteger(room))) {
    throw fail(400, wording("room.error.pinned_order_shape"));
  }

  if (named.length > PINNED_ROOMS_MOST) {
    throw fail(413, wording("room.error.pinned_order_too_long", { count: PINNED_ROOMS_MOST }));
  }

  const rooms = readPinnedRooms(named);

  await saveOwnPinnedRooms(signed.name, rooms, Date.now(), signed.id);

  return { rooms };
});
