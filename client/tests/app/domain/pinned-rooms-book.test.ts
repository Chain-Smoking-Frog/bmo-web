import { describe, expect, test } from "bun:test";

import { forgetPinnedRooms, heldPinnedRoomsBook, pinnedRoomsBook } from "../../../apps/web/app/domain/pinned-rooms-book";
import { changedPins, PINNED_ROOMS_MOST } from "../../../apps/web/shared/pinned-rooms";

import type { PinChange } from "../../../apps/web/shared/pinned-rooms";

// The reader's own pinned rooms as a tab holds them (docs/web.md, 「Sidebar」): what a failed read, a late one and a
// change refused each leave standing.

interface Asked {
  change: PinChange | null;
  answer: (rooms: number[]) => Promise<void>;
  refuse: (why: string) => Promise<void>;
}

// Lets every promise already settled run what waits on it.
const settled = () => new Promise<void>((done) => setImmediate(done));

// A book over a store whose every call waits for the test to answer it, in the order they were made.
function standing() {
  const asked: Asked[] = [];
  const ask = (change: PinChange | null) =>
    new Promise<number[]>((resolve, reject) => {
      asked.push({
        change,
        answer: async (rooms) => {
          resolve(rooms);
          await settled();
        },
        refuse: async (why) => {
          reject(new Error(why));
          await settled();
        }
      });
    });

  const store = { read: () => ask(null), change: ask };

  return { asked, store, book: pinnedRoomsBook(store) };
}

async function holding(rooms: number[]) {
  const stood = standing();

  void stood.book.read();
  await stood.asked[0]!.answer(rooms);
  stood.asked.length = 0;

  return stood;
}

describe("a read of the pinned rooms that fails", () => {
  test("leaves the list last read, says so, and is taken back by the next answer", async () => {
    const { asked, book } = await holding([1, 2]);

    void book.read();
    await asked[0]!.refuse("unreachable");
    expect([book.rooms.value, book.known.value, book.reading.value]).toEqual([[1, 2], true, false]);
    expect(book.failure.value).toMatchObject({ message: "unreachable" });

    void book.change({ room: 3, pinned: true });
    await settled();
    await asked[1]!.answer([1, 2, 3]);
    expect([book.rooms.value, book.failure.value]).toEqual([[1, 2, 3], null]);
  });

  test("lets nothing be changed where no read ever answered", async () => {
    const { asked, book } = standing();

    void book.read();
    await asked[0]!.refuse("unreachable");

    const told = book.change({ room: 3, pinned: true }).then(() => "made", () => "refused");

    expect(await Promise.race([told, settled().then(() => "sent")])).toBe("refused");
    expect(asked).toHaveLength(1);
    expect([book.known.value, book.rooms.value]).toEqual([false, []]);
  });
});

describe("changes of the pinned rooms", () => {
  test("go one room at a time in the order they were made, all standing at once, each answer the list from then on", async () => {
    const { asked, book } = await holding([1, 2]);

    void book.change({ room: 3, pinned: true });
    void book.change({ room: 1, pinned: false });
    await settled();
    expect(book.rooms.value).toEqual([2, 3]);
    expect(asked.map((one) => one.change)).toEqual([{ room: 3, pinned: true }]);

    // Another tab pinned 9 meanwhile, which the answer brings.
    await asked[0]!.answer([1, 2, 9, 3]);
    expect(asked[1]!.change).toEqual({ room: 1, pinned: false });
    expect(book.rooms.value).toEqual([2, 9, 3]);

    await asked[1]!.answer([2, 9, 3]);
    expect(book.rooms.value).toEqual([2, 9, 3]);
    expect(asked).toHaveLength(2);
  });

  test("refused are taken back alone and told, and the list is read again once the rest are answered", async () => {
    const { asked, book } = await holding([1, 2]);
    const refused = book.change({ room: 3, pinned: true }).catch((error: Error) => error.message);
    const kept = book.change({ room: 4, pinned: true });

    await settled();
    await asked[0]!.refuse("no room");
    expect(await refused).toBe("no room");
    expect(book.rooms.value).toEqual([1, 2, 4]);
    expect(asked.map((one) => one.change)).toEqual([{ room: 3, pinned: true }, { room: 4, pinned: true }]);

    await asked[1]!.answer([1, 2, 4]);
    await kept;
    expect(asked[2]!.change).toBeNull();
    await asked[2]!.answer([1, 2, 4, 5]);
    expect(book.rooms.value).toEqual([1, 2, 4, 5]);
  });

  test("past the ceiling show nothing and are still the server's to refuse", async () => {
    const full = Array.from({ length: PINNED_ROOMS_MOST }, (_, at) => at);
    const { asked, book } = await holding(full);

    void book.change({ room: 900, pinned: true }).catch(() => undefined);
    await settled();
    expect(book.rooms.value).toEqual(full);
    expect(asked).toHaveLength(1);
  });
});

describe("a read a change overlaps", () => {
  test("is left behind, whether it answers between two changes or after both, and made once more", async () => {
    for (const late of [false, true]) {
      const { asked, book } = await holding([1]);

      void book.read();
      void book.change({ room: 2, pinned: true });
      void book.change({ room: 3, pinned: true });
      await settled();
      await asked[1]!.answer([1, 2]);

      if (!late) await asked[0]!.answer([1]);
      expect(book.rooms.value).toEqual([1, 2, 3]);

      await asked[2]!.answer([1, 2, 3]);
      expect(asked.map((one) => one.change)).toEqual([null, { room: 2, pinned: true }, { room: 3, pinned: true }, null]);

      if (late) await asked[0]!.answer([1]);
      expect(book.rooms.value).toEqual([1, 2, 3]);

      await asked[3]!.answer([1, 2, 3, 4]);
      expect([book.rooms.value, book.reading.value]).toEqual([[1, 2, 3, 4], false]);
    }
  });

  test("asked for while a change is on its way waits for it", async () => {
    const { asked, book } = await holding([1]);

    void book.change({ room: 2, pinned: true });
    await settled();
    void book.read();
    void book.read();
    expect(asked).toHaveLength(1);

    await asked[0]!.answer([1, 2]);
    expect(asked.map((one) => one.change)).toEqual([{ room: 2, pinned: true }, null]);
  });

  test("gives way to a later read, whichever answers last", async () => {
    const { asked, book } = await holding([1]);

    void book.read();
    void book.read();
    await asked[1]!.answer([1, 2]);
    await asked[0]!.refuse("cut off");
    expect([book.rooms.value, book.failure.value]).toEqual([[1, 2], null]);
  });
});

test("two tabs changing one list keep each other's pins", async () => {
  let stored = [1];
  const store = {
    read: async () => [...stored],
    change: async (change: PinChange) => (stored = changedPins(stored, change)!)
  };
  const tabs = [pinnedRoomsBook(store), pinnedRoomsBook(store)] as const;

  await Promise.all(tabs.map((tab) => tab.read()));
  await tabs[0].change({ room: 2, pinned: true });
  await tabs[1].change({ room: 3, pinned: true });

  expect(stored).toEqual([1, 2, 3]);
});

// A call made after the login changed goes out under the next login.
test("a book let go of sends no change still waiting its turn, and reads nothing again", async () => {
  const { asked, store } = standing();
  const book = heldPinnedRoomsBook("account-a", store);

  void book.read();
  await asked[0]!.answer([1, 2]);

  const sent = book.change({ room: 3, pinned: true }).catch((error: Error) => error.message);
  const waiting = book.change({ room: 4, pinned: true }).then(() => "made", () => "refused");

  await settled();
  forgetPinnedRooms();
  await asked[1]!.refuse("signed out");
  void book.read();
  await settled();

  expect(asked.map((one) => one.change)).toEqual([null, { room: 3, pinned: true }]);
  expect(await sent).toBe("signed out");
  expect(await waiting).toBe("refused");
});
