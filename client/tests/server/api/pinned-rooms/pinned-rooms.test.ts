import { beforeEach, describe, expect, test } from "bun:test";

import { useWebSql } from "../../../../apps/web/server/utils/db";
import { ownPinnedRooms } from "../../../../apps/web/server/utils/pinned-rooms";
import { PINNED_ROOMS_MOST } from "../../../../apps/web/shared/pinned-rooms";
import { wording } from "../../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../../support/globals";
import { asked, routeOf } from "../../../support/nitro";
import { answer, standIn } from "../../../support/units";
import { scratchWebDatabase } from "../../../support/web-database";

import type { PinnedRooms } from "../../../../apps/web/shared/types";

// The rooms an account pinned for itself, read and changed by that account alone, each under the number it has now
// (docs/accounts.md, 「A person's own pinned rooms」).

await scratchWebDatabase();

const accountA = { name: "account-a", id: 1 };
const accountB = { name: "account-b", id: null };
const globals: Record<string, unknown> = globalThis;
let signed: { name: string; id: number | null } | null = accountA;

globalsRestoredAfter(["signedInUser"]);
globals.signedInUser = async () => {
  if (signed === null) throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });

  return signed;
};

const get = await routeOf<PinnedRooms>(import("../../../../apps/web/server/api/pinned-rooms.get"));
const put = await routeOf<PinnedRooms>(import("../../../../apps/web/server/api/pinned-rooms.put"));
const patch = await routeOf<PinnedRooms>(import("../../../../apps/web/server/api/pinned-rooms.patch"));

// The rooms the reader reads, and the receiver's moves: where each old number leads, those undone since, and what
// happens as the list of them is answered for the nth time.
let readable: number[] = [];
let moves: Record<number, number> = {};
let undone: number[] = [];
let listed = 0;
let onList: (nth: number) => Response | Promise<Response | void> | void = () => {};

standIn("RECEIVER", async (one) => {
  if (one.path === "/room-moves") {
    const now = answer({
      items: [
        ...Object.entries(moves).map(([from, to]) => ({ fromRoomId: Number(from), toRoomId: to, movedAt: 1, undoneAt: null })),
        ...undone.map((from) => ({ fromRoomId: from, toRoomId: 999, movedAt: 1, undoneAt: 2 }))
      ]
    });

    return (await onList(++listed)) ?? now;
  }

  const to = moves[Number(/^\/room-moves\/(-?\d+)$/.exec(one.path)?.[1])];

  return to === undefined ? answer({ code: "not-found", error: "Nothing stands there." }, 404) : answer({ toRoomId: to, messageId: null });
});

const read = async () => (await asked(get, { context: { readableRooms: new Set(readable) } })) as { status: number; answer: PinnedRooms | null };
const change = async (body: unknown) => await asked(patch, { body, context: { readableRooms: new Set(readable) } });

async function kept(rooms: number[]): Promise<void> {
  await useWebSql().run(
    `INSERT INTO web_pinned_rooms (user_name, user_id, rooms, updated_at) VALUES ('account-a', 1, $1, 1)
     ON CONFLICT (user_name) DO UPDATE SET rooms = excluded.rooms`,
    JSON.stringify(rooms)
  );
}

beforeEach(async () => {
  await useWebSql().run("DELETE FROM web_pinned_rooms");
  signed = accountA;
  readable = [];
  moves = {};
  undone = [];
  listed = 0;
  onList = () => {};
});

describe("an account's own pinned rooms", () => {
  test("are that account's alone, each change leaving every other room as it stands", async () => {
    expect((await read()).answer).toEqual({ rooms: [] });
    expect((await change({ room: 41, pinned: true })).answer).toEqual({ rooms: [41] });
    expect((await change({ room: -42, pinned: true })).answer).toEqual({ rooms: [41, -42] });

    signed = accountB;
    expect((await read()).answer).toEqual({ rooms: [] });
    await change({ room: 43, pinned: true });

    signed = accountA;
    expect((await change({ room: -42, pinned: true, before: 41 })).answer).toEqual({ rooms: [-42, 41] });
    expect((await change({ room: 41, pinned: false })).answer).toEqual({ rooms: [-42] });
    expect((await read()).answer).toEqual({ rooms: [-42] });

    signed = accountB;
    expect((await read()).answer).toEqual({ rooms: [43] });
  });

  test("keep every one of several changes made at once", async () => {
    await kept([1, 2]);

    const pinned = Array.from({ length: 12 }, (_, at) => 100 + at);
    const answered = await Promise.all([change({ room: 1, pinned: false }), ...pinned.map((room) => change({ room, pinned: true }))]);

    expect(answered.map((one) => one.status)).toEqual(answered.map(() => 200));
    expect((await ownPinnedRooms("account-a")).toSorted((one, other) => one - other)).toEqual([2, ...pinned]);
  });

  test("stand as they were where the change is no change of one room or passes the ceiling", async () => {
    const full = Array.from({ length: PINNED_ROOMS_MOST }, (_, at) => at);

    await kept(full);

    for (const body of [null, {}, { room: 41 }, { room: "41", pinned: true }, { room: 4.5, pinned: true }, { room: 41, pinned: "yes" }, { room: 41, pinned: true, before: "1" }]) {
      expect(await change(body)).toMatchObject({ status: 400, message: wording("room.error.pinned_order_shape") });
    }

    expect(await change({ room: 900, pinned: true })).toMatchObject({ status: 413 });
    expect(await ownPinnedRooms("account-a")).toEqual(full);
  });

  test("are written whole by the order's own route, refused where it is no list of rooms or too long", async () => {
    expect((await asked(put, { body: { rooms: [43, 41, 43] } })).answer).toEqual({ rooms: [43, 41] });

    for (const body of [null, {}, { rooms: "41" }, { rooms: [41, "42"] }, { rooms: [4.5] }]) expect((await asked(put, { body })).status).toBe(400);

    expect((await asked(put, { body: { rooms: Array.from({ length: PINNED_ROOMS_MOST + 1 }, (_, at) => at) } })).status).toBe(413);
    expect(await ownPinnedRooms("account-a")).toEqual([43, 41]);
  });

  test("are neither read nor written with nobody signed in", async () => {
    signed = null;
    expect((await read()).status).toBe(401);
    expect((await change({ room: 41, pinned: true })).status).toBe(401);
    expect((await asked(put, { body: { rooms: [41] } })).status).toBe(401);
  });

  test("are none where the stored text does not read as a list", async () => {
    await useWebSql().run("INSERT INTO web_pinned_rooms (user_name, rooms, updated_at) VALUES ($1, $2, $3)", "account-a", "not a list", 1);
    expect(await ownPinnedRooms("account-a")).toEqual([]);
  });
});

describe("a pinned room given another number", () => {
  const OLD = -12;
  const NEW = -1012;

  test("is read under the new one before the account service has moved the row, and stored so by the next change", async () => {
    await kept([3, OLD, 4]);
    moves = { [OLD]: NEW };
    readable = [NEW];

    expect((await read()).answer).toEqual({ rooms: [3, NEW, 4] });
    expect(await ownPinnedRooms("account-a")).toEqual([3, OLD, 4]);
    expect((await change({ room: 5, pinned: true })).answer).toEqual({ rooms: [3, NEW, 4, 5] });
    expect(await ownPinnedRooms("account-a")).toEqual([3, NEW, 4, 5]);
  });

  test("is pinned, placed and let go under the new one where the change still names the old", async () => {
    moves = { [OLD]: NEW };
    readable = [NEW];

    expect((await change({ room: OLD, pinned: true })).answer).toEqual({ rooms: [NEW] });
    expect((await change({ room: 5, pinned: true, before: OLD })).answer).toEqual({ rooms: [5, NEW] });
    expect((await change({ room: OLD, pinned: false })).answer).toEqual({ rooms: [5] });
    expect(await ownPinnedRooms("account-a")).toEqual([5]);
  });

  test("stands once, in the earlier place, where both numbers are pinned", async () => {
    await kept([OLD, 3, NEW]);
    moves = { [OLD]: NEW };
    readable = [NEW];

    expect((await read()).answer).toEqual({ rooms: [NEW, 3] });
  });

  // The receiver lists no move at the first ask; before the change is written, the room moves and the account service
  // moves the stored rows, which it does only once.
  const meanwhile: [string, number[], unknown, number[]][] = [
    ["pinned", [3], { room: OLD, pinned: true }, [3, NEW]],
    ["let go", [3, OLD], { room: OLD, pinned: false }, [3]],
    ["put in front of another", [3, OLD], { room: OLD, pinned: true, before: 3 }, [NEW, 3]],
    ["named as the place of another", [OLD, 3], { room: 5, pinned: true, before: OLD }, [5, NEW, 3]]
  ];

  test.each(meanwhile)("leaves no old number behind where it moves as it is %s", async (_, before, body, after) => {
    await kept(before);
    readable = [NEW];
    onList = async (nth) => {
      if (nth !== 1) return;

      await kept(before.map((room) => (room === OLD ? NEW : room)));
      moves = { [OLD]: NEW };
    };

    expect((await change(body)).answer).toEqual({ rooms: after });
    expect(await ownPinnedRooms("account-a")).toEqual(after);
  });

  test("keeps a change another tab makes between the two asks", async () => {
    await kept([3, OLD]);
    readable = [NEW];
    onList = async (nth) => {
      if (nth !== 2) return;

      await kept([...(await ownPinnedRooms("account-a")), 77]);
      moves = { [OLD]: NEW };

      return answer({ items: [{ fromRoomId: OLD, toRoomId: NEW, movedAt: 1, undoneAt: null }] });
    };

    expect((await change({ room: 5, pinned: true })).answer).toEqual({ rooms: [3, NEW, 5, 77] });
  });

  test("is not told to a reader who does not read the room under it, nor followed where the move was undone", async () => {
    await kept([OLD, -13]);
    moves = { [OLD]: NEW };
    undone = [-13];

    expect((await read()).answer).toEqual({ rooms: [OLD, -13] });
    expect((await change({ room: 5, pinned: true })).answer).toEqual({ rooms: [OLD, -13, 5] });
  });

  test("is a refusal where the receiver cannot say so, the stored rooms left as they stand", async () => {
    await kept([OLD]);
    onList = () => answer({ code: "failed", error: "The store does not answer." }, 500);

    expect((await read()).status).toBe(502);
    expect((await change({ room: 5, pinned: true })).status).toBe(502);
    expect(await ownPinnedRooms("account-a")).toEqual([OLD]);
  });

  test("leaves a change kept where the receiver fails only once it was written", async () => {
    await kept([3]);
    onList = (nth) => (nth === 1 ? undefined : answer({ code: "failed", error: "The store does not answer." }, 500));

    expect(await change({ room: 5, pinned: true })).toMatchObject({ status: 200, answer: { rooms: [3, 5] } });
    expect(await ownPinnedRooms("account-a")).toEqual([3, 5]);
  });

  test("is a number that never moved where the receiver serves no list of moves", async () => {
    await kept([OLD]);
    onList = () => answer({ code: "no-route", error: "No such route." }, 404);

    expect((await read()).answer).toEqual({ rooms: [OLD] });
  });
});
