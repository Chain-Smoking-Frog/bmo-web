import { beforeEach, describe, expect, test } from "bun:test";

import { useWebSql } from "../../../../apps/web/server/utils/db";
import { ownPinnedRooms } from "../../../../apps/web/server/utils/pinned-rooms";
import { PINNED_ROOMS_MOST } from "../../../../apps/web/shared/pinned-rooms";
import { globalsRestoredAfter } from "../../../support/globals";
import { standInHandler } from "../../../support/route-handler";
import { scratchWebDatabase } from "../../../support/web-database";

// The rooms an account pinned for itself, written whole and read back by that account alone (docs/accounts.md, 「A
// person's own pinned rooms」).

await scratchWebDatabase();

const globals: Record<string, unknown> = globalThis;
let signed: { name: string; id: number | null } | null = null;

globalsRestoredAfter(["defineEventHandler", "fail", "readBody", "signedInUser"]);
globals.defineEventHandler = (handler: unknown) => handler;
globals.fail = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });
globals.readBody = async (event: { body: unknown }) => event.body;
globals.signedInUser = async () => {
  if (signed === null) throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });

  return signed;
};

const get = standInHandler((await import("../../../../apps/web/server/api/pinned-rooms.get")).default);
const put = standInHandler((await import("../../../../apps/web/server/api/pinned-rooms.put")).default);
const accountA = { name: "account-a", id: 1 };
const accountB = { name: "account-b", id: null };

beforeEach(async () => {
  await useWebSql().run("DELETE FROM web_pinned_rooms");
  signed = accountA;
});

describe("an account's own pinned rooms", () => {
  test("are that account's alone, each write standing whole in place of the last", async () => {
    expect(await get({})).toEqual({ rooms: [] });
    expect(await put({ body: { rooms: [41, -42, 43] } })).toEqual({ rooms: [41, -42, 43] });

    signed = accountB;
    expect(await get({})).toEqual({ rooms: [] });
    await put({ body: { rooms: [43] } });

    signed = accountA;
    expect(await get({})).toEqual({ rooms: [41, -42, 43] });
    expect(await put({ body: { rooms: [43, 41, 43] } })).toEqual({ rooms: [43, 41] });
    expect(await get({})).toEqual({ rooms: [43, 41] });

    await put({ body: { rooms: [] } });
    expect(await get({})).toEqual({ rooms: [] });

    signed = accountB;
    expect(await get({})).toEqual({ rooms: [43] });
  });

  test("stand as they were where the order written is no list of room numbers or is too long", async () => {
    await put({ body: { rooms: [41] } });

    for (const body of [null, {}, { rooms: "41" }, { rooms: [41, "42"] }, { rooms: [4.5] }]) {
      await expect(put({ body })).rejects.toMatchObject({ statusCode: 400 });
    }

    const long = Array.from({ length: PINNED_ROOMS_MOST + 1 }, (_, at) => at);

    await expect(put({ body: { rooms: long } })).rejects.toMatchObject({ statusCode: 413 });
    expect(await get({})).toEqual({ rooms: [41] });
  });

  test("are neither read nor written with nobody signed in", async () => {
    signed = null;
    await expect(get({})).rejects.toMatchObject({ statusCode: 401 });
    await expect(put({ body: { rooms: [41] } })).rejects.toMatchObject({ statusCode: 401 });
  });

  test("are none where the stored text does not read as a list", async () => {
    await useWebSql().run("INSERT INTO web_pinned_rooms (user_name, rooms, updated_at) VALUES ($1, $2, $3)", "account-a", "not a list", 1);
    expect(await ownPinnedRooms("account-a")).toEqual([]);
  });
});
