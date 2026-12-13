import { describe, expect, test } from "bun:test";

import { asked, readingIn, routeOf } from "../../support/nitro";
import { rawNumber } from "../../support/raw-number";
import { answer, standIn } from "../../support/units";

import { readSend, sendOnce } from "../../../apps/web/server/utils/send-keys";

import type { MovedRoom } from "../../../apps/web/shared/types";

// Where a room's old number leads (docs/web.md, 「A room given another number」): answered to whoever reads the room under
// its new number, the message by its exact id, and to anyone else as a room that does not stand.

const OLD = -12;
const NEW = -1012;
// Another move, which nothing has asked after until a send's key is.
const SENT = { from: -14, to: -1014 };
// A number a JavaScript number does not hold.
const THERE = "3973025898369060354";

const receiver = standIn("RECEIVER", (one) => {
  if (one.path === `/room-moves/${OLD}`) return answer({ fromRoomId: OLD, toRoomId: NEW, messageId: null });
  if (one.path === `/room-moves/${OLD}?messageId=41`) return answer({ fromRoomId: OLD, toRoomId: NEW, messageId: rawNumber(THERE) });

  if (one.path === `/room-moves/${SENT.from}`) return answer({ fromRoomId: SENT.from, toRoomId: SENT.to, messageId: null });

  return answer({ code: "not-found", error: "Nothing stands there." }, 404);
});

const route = await routeOf<MovedRoom>(import("../../../apps/web/server/api/rooms/[chatId]/moved.get"));
const reader = readingIn([NEW, SENT.to], route);
const stranger = readingIn([], route);
const params = { chatId: String(OLD) };

describe("where a room's old number leads", () => {
  test("is the room's number now, with the message's own there by its digits", async () => {
    expect(await asked(reader, { params })).toMatchObject({ status: 200, answer: { chatId: NEW, messageId: null } });
    expect(await asked(reader, { params, query: { at: "41" } })).toMatchObject({ status: 200, answer: { chatId: NEW, messageId: THERE } });
  });

  test("is refused a person who does not read the new room exactly as a number that leads nowhere is", async () => {
    const refused = await asked(stranger, { params, query: { at: "41" } });

    expect(refused.status).toBe(404);
    expect(await asked(reader, { params: { chatId: "-13" } })).toEqual(refused);
    expect(receiver.asked.length).toBeGreaterThan(0);
  });

  test("has a send's key answered under the old number answer under the new one", async () => {
    const key = "key-moved-0000000001";
    const params = { chatId: String(SENT.from) };

    await sendOnce(SENT.from, key, async () => "there", () => "going");
    await asked(stranger, { params });
    expect(await readSend(SENT.to, key)).toEqual({ state: "unknown" });

    await asked(reader, { params });
    expect(await readSend<string>(SENT.to, key)).toEqual({ state: "answered", answer: "there" });
  });
});
