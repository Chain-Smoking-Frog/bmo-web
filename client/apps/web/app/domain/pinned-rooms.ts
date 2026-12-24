import { useIsland } from "bmo-ui/app/domain/island";
import { useInitialRead } from "bmo-ui/app/domain/loading";

import { readPinnedRooms } from "#shared/pinned-rooms";

import { useLiveRefresh } from "./events";

import type { PinnedRooms } from "#shared/types";
import type { ComputedRef, Ref } from "vue";

// The rooms the reader stands above the rest of their own sidebar, and in what order (docs/web.md,
// 「Sidebar」). The order is the reader's own and the console keeps it on the server, so it stands in
// another browser and on another device; it is a different thing from the pinned order the receiver
// keeps for the whole deployment, which the room screen's own pin writes.

/**
 * Whether a room of the sidebar is in a reader's hand right now. A carry reads where the rows stand
 * as it moves, so a list that reorders under it would land the row on another room's place: the room
 * list holds its re-read while this stands, and reads again once the row is down.
 */
export function useRoomCarry(): Ref<boolean> {
  return useState<boolean>("room-carry", () => false);
}

export interface OwnPinnedRooms {
  // The rooms pinned, first to last.
  rooms: ComputedRef<number[]>;
  // Whether the first read is still going. Until it has answered the sidebar knows of no pin, so it stands
  // neither the run's heading nor a handle: an empty run shown before the pins arrive would say the reader
  // pinned nothing and then take it back.
  reading: ComputedRef<boolean>;
  // Whether an order is on its way to the server; nothing is carried while one is.
  saving: Ref<boolean>;
  // The order written whole as a carry or a key-move lands it, standing at once and put back where
  // it stood if the server refuses it.
  keep: (rooms: readonly number[]) => Promise<void>;
}

// The writes of the order every reader of it shares: how many began or ended, and how many are on their way.
interface PinnedWrites {
  turns: number;
  open: number;
}

/** The reader's own pinned rooms, read once the shell stands and written whole on every change. */
export function useOwnPinnedRooms(): OwnPinnedRooms {
  const { t } = useI18n();
  const island = useIsland(t);
  const writes = useState<PinnedWrites>("pinned-rooms-writes", () => ({ turns: 0, open: 0 }));
  const shown = useNuxtData<PinnedRooms>("pinned-rooms");
  // Every row's menu reads the order as the sidebar does, so a read may still be on its way as a write lands. A
  // read that a write began or ended during, or answering while one is on its way, stands for an order already
  // replaced: the order shown stays, and the write's own answer settles it.
  const { data, status } = useAsyncData<PinnedRooms>(
    "pinned-rooms",
    async () => {
      const turns = writes.value.turns;
      const answered = await $fetch<PinnedRooms>("/api/pinned-rooms");
      const overtaken = writes.value.turns !== turns || writes.value.open > 0;

      return overtaken ? (shown.data.value ?? answered) : answered;
    },
    { lazy: true, server: false, default: () => ({ rooms: [] }) }
  );
  const saving = ref(false);
  const reading = useInitialRead(status);
  const rooms = computed<number[]>(() => readPinnedRooms(data.value?.rooms));

  async function keep(order: readonly number[]): Promise<void> {
    const stood = rooms.value;

    writes.value = { turns: writes.value.turns + 1, open: writes.value.open + 1 };
    data.value = { rooms: [...order] };
    saving.value = true;

    try {
      const answered = await $fetch<PinnedRooms>("/api/pinned-rooms", { method: "PUT", body: { rooms: [...order] } });

      data.value = { rooms: readPinnedRooms(answered.rooms) };
    } catch (error) {
      data.value = { rooms: stood };
      island.fail(error, t("screens.error.pin_order_failed"));
    } finally {
      writes.value = { turns: writes.value.turns + 1, open: writes.value.open - 1 };
      saving.value = false;
    }
  }

  return { rooms, reading, saving, keep };
}

/**
 * Reads the reader's own pins again where a room was given another number, which puts the new one in the old one's
 * place on the server, and where the stream comes back from a drop: an order written from the old number would undo
 * the move. The sidebar alone asks, since it stands as long as the console does.
 */
export function useLivePinnedRooms(): void {
  const carrying = useRoomCarry();

  useLiveRefresh(() => void refreshNuxtData("pinned-rooms"), { on: ["room-moved"], busy: () => carrying.value });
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
