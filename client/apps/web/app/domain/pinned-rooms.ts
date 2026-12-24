import { useIsland } from "bmo-ui/app/domain/island";

import { useLiveRefresh } from "./events";
import { pinnedRoomsBook } from "./pinned-rooms-book";

import type { PinChange } from "#shared/pinned-rooms";
import type { PinnedRooms } from "#shared/types";
import type { PinnedRoomsBook } from "./pinned-rooms-book";

// The rooms the reader stands above the rest of their own sidebar, and in what order (docs/web.md,
// 「Sidebar」). The order is the reader's own and the console keeps it on the server, so it stands in
// another browser and on another device; it is a different thing from the pinned order the receiver
// keeps for the whole deployment, which the room screen's own pin writes.

const ADDRESS = "/api/pinned-rooms";

// The book of the account signed in, one for the tab, so the sidebar and every room's menu show and change one list.
let held: { account: string; book: PinnedRoomsBook } | null = null;

function bookOf(account: string): PinnedRoomsBook {
  if (held?.account === account) return held.book;

  const book = pinnedRoomsBook({
    read: async () => (await $fetch<PinnedRooms>(ADDRESS)).rooms,
    change: async (change) => (await $fetch<PinnedRooms>(ADDRESS, { method: "PATCH", body: change })).rooms
  });

  // The server renders for many readers in one process, so it keeps none of theirs.
  if (import.meta.client) held = { account, book };

  return book;
}

/** The reader's own pinned rooms, read once the browser stands them. A change that is refused is told to the reader. */
export function useOwnPinnedRooms(): PinnedRoomsBook {
  const { t } = useI18n();
  const island = useIsland(t);
  const book = bookOf(useUserSession().user.value?.name ?? "");

  onMounted(() => {
    if (!book.known.value && !book.reading.value) void book.read();
  });

  return {
    ...book,
    change: async (change: PinChange) => {
      try {
        await book.change(change);
      } catch (error) {
        island.fail(error, t("screens.error.pin_order_failed"));
      }
    }
  };
}

/**
 * Reads the reader's own pins again where a room was given another number, which they are answered under from then
 * on, and where the stream comes back from a drop. The sidebar alone asks, since it stands as long as the console does.
 */
export function useLivePinnedRooms(book: PinnedRoomsBook): void {
  useLiveRefresh(() => void book.read(), { on: ["room-moved"] });
}

/** One pin a room's menu offers: whose order it writes, and whether it pins the room there or lets it go. */
export interface PinOffer {
  whose: "everyone" | "mine";
  on: boolean;
}

/**
 * The pins a room's menu offers (docs/web.md, 「A room's menu in a room list」). The order pinned for everyone is one
 * list for every reader, which only who manages the room sets. A reader's own is theirs to set, once it has been
 * read; a room pinned for everyone stands above every own pin already, so there an own pin is only let go.
 */
export function pinOffers(room: { everyone: boolean; mine: boolean }, may: { manages: boolean; ownRead: boolean }): PinOffer[] {
  const offers: PinOffer[] = [];

  if (may.manages) offers.push({ whose: "everyone", on: !room.everyone });
  if (may.ownRead && (room.mine || !room.everyone)) offers.push({ whose: "mine", on: !room.mine });

  return offers;
}
