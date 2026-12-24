import { wording } from "#shared/wording";

import { changeOwnPinnedRooms } from "../utils/pinned-rooms";

import type { PinChange } from "#shared/pinned-rooms";
import type { PinnedRooms } from "#shared/types";

// One room of the logged-in account's own pinned rooms pinned, moved or let go, every other left as it stands, so
// two tabs changing the order at once keep both changes. The answer is the order the change left.
export default defineEventHandler(async (event): Promise<PinnedRooms> => {
  const signed = await signedInUser(event);
  const change = pinChangeIn(await readBody(event));

  if (change === null) throw fail(400, wording("room.error.pinned_order_shape"));

  return { rooms: await changeOwnPinnedRooms(event, signed, change) };
});

/** The change a body names, or null where it names none. */
function pinChangeIn(body: unknown): PinChange | null {
  const { room, pinned, before } = (body ?? {}) as Record<string, unknown>;

  if (!isRoom(room)) return null;
  if (pinned === false) return { room, pinned };
  if (pinned !== true) return null;
  if (before === undefined) return { room, pinned };

  return before === null || isRoom(before) ? { room, pinned, before } : null;
}

function isRoom(value: unknown): value is number {
  return Number.isSafeInteger(value);
}
