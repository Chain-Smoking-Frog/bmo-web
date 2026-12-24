import { computed, shallowRef } from "vue";

import { changedPins } from "#shared/pinned-rooms";

import type { PinChange } from "#shared/pinned-rooms";
import type { ComputedRef, Ref } from "vue";

// The reader's own pinned rooms as one browser tab holds them (docs/web.md, 「Sidebar」): the list the server last
// answered, and the changes on their way to it. A change is one room's, never the whole list, so a list read late or
// not at all is never written over the server's.

/** Where the pinned rooms are kept: read whole, and changed one room at a time, each change answering the list it left. */
export interface PinnedRoomsStore {
  read: () => Promise<number[]>;
  change: (change: PinChange) => Promise<number[]>;
}

export interface PinnedRoomsBook {
  /** The rooms pinned, first to last, with every change on its way already made; none before the first answer. */
  rooms: ComputedRef<number[]>;
  /** Whether the server has answered the list at all. */
  known: ComputedRef<boolean>;
  reading: Readonly<Ref<boolean>>;
  /** Why the last read brought nothing, or null; the list it answered before that stands. */
  failure: Readonly<Ref<unknown>>;
  /** Reads the list again, once the changes on their way are answered. A read that fails is told by `failure`. */
  read: () => Promise<void>;
  /** Makes one change after those before it. One refused is taken back alone, rejects, and has the list read again. */
  change: (change: PinChange) => Promise<void>;
  /** Asks nothing of the server from here on: a change still waiting its turn rejects unsent, and no read is made. */
  close: () => void;
}

export function pinnedRoomsBook(store: PinnedRoomsStore): PinnedRoomsBook {
  const kept = shallowRef<number[] | null>(null);
  const waiting = shallowRef<PinChange[]>([]);
  const reading = shallowRef(false);
  const failure = shallowRef<unknown>(null);
  // The read whose answer counts: a later read and a change each leave the ones before them behind.
  let current = 0;
  // Whether a read was asked for, or left behind, that no change's answer stands in for.
  let owed = false;
  let closed = false;
  let line: Promise<void> = Promise.resolve();

  async function read(): Promise<void> {
    if (closed) return;

    if (waiting.value.length > 0) {
      owed = true;

      return;
    }

    const mine = ++current;

    reading.value = true;

    try {
      const answered = await store.read();

      if (mine !== current) return;

      kept.value = answered;
      failure.value = null;
    } catch (error) {
      if (mine !== current) return;

      failure.value = error ?? new Error("the pinned rooms were not read");
    }

    reading.value = false;
  }

  async function send(change: PinChange): Promise<void> {
    try {
      if (closed) throw new Error("the pinned rooms were let go of");

      kept.value = await store.change(change);
      failure.value = null;
    } catch (error) {
      owed = true;

      throw error;
    } finally {
      waiting.value = waiting.value.filter((one) => one !== change);

      if (owed && waiting.value.length === 0) {
        owed = false;
        void read();
      }
    }
  }

  function change(asked: PinChange): Promise<void> {
    if (kept.value === null) return Promise.reject(new Error("the pinned rooms are not read yet"));

    if (reading.value) {
      current += 1;
      reading.value = false;
      owed = true;
    }

    const own = { ...asked };

    waiting.value = [...waiting.value, own];

    const sent = line.then(() => send(own));

    line = sent.catch(() => undefined);

    return sent;
  }

  return {
    // A change past the ceiling is the server's to refuse, and shows nothing meanwhile.
    rooms: computed(() => waiting.value.reduce((list, one) => changedPins(list, one) ?? list, kept.value ?? [])),
    known: computed(() => kept.value !== null),
    reading,
    failure,
    read,
    change,
    close: () => {
      closed = true;
    }
  };
}

// The book of the account signed in, one for the tab, so the sidebar and every room's menu show and change one list.
let held: { account: string; book: PinnedRoomsBook } | null = null;

/** The tab's one book of an account's pinned rooms, opened over the store where the tab holds none of that account. */
export function heldPinnedRoomsBook(account: string, store: PinnedRoomsStore): PinnedRoomsBook {
  if (held?.account !== account) held = { account, book: pinnedRoomsBook(store) };

  return held.book;
}

/** The tab's book let go of as the login changes, so the next login reads its own and nothing asked for by the one
 * before it goes out under it. */
export function forgetPinnedRooms(): void {
  held?.book.close();
  held = null;
}
