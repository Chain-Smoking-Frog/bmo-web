import { describe, expect, test } from "bun:test";

import { firstLine, ROOM_GATHER_MS, ROOM_QUIET_MS, RoomRinger, roomPush } from "../../../apps/web/server/utils/roomnews";
import { QuestionTies } from "../../../apps/web/server/utils/question-tie";
import { RoomWatchers } from "../../../apps/web/server/utils/watching";

import type { RoomLine } from "../../../apps/web/server/utils/roomnews";
import type { PushPayload } from "../../../apps/web/shared/types";
import { wording } from "../../../apps/web/shared/wording";
import { ROOM_ID as ROOM } from "../../support/ids";
import KO from "../../fixtures/server/utils/roomnews.test.ko.json";

// What an agent saying something in a room rings (docs/web.md, 「Notifications」): one notification a
// room, gathered, counted since they last looked, and none to an account looking at that room.

// The first message of the round a question's instruction opened, and when that round opened, in epoch seconds.
const TIED_FROM = 100;
const NOTICE = 40;
const ROUND_SINCE = 1_000;

interface Bench {
  ringer: RoomRinger;
  watchers: RoomWatchers;
  ties: QuestionTies;
  // What each ringing gave the desk's device where it gave it anything, and what it gave the phone's.
  sent: { payload: PushPayload; looking: string[] }[];
  phone: (PushPayload | null)[];
  // Moves the clock and runs every wait that has come due.
  pass: (ms: number) => Promise<void>;
  rows: Map<string, RoomLine>;
  now: () => number;
}

// `opened` answers what the round a question's instruction opened settled, once that round has ended.
function bench(opened: () => Promise<number[]> = async () => [NOTICE]): Bench {
  let clock = 1_000_000;
  const waits: { at: number; run: () => void }[] = [];
  const sent: Bench["sent"] = [];
  const rows = new Map<string, RoomLine>();
  const watchers = new RoomWatchers(90_000);
  const phone: Bench["phone"] = [];
  // Room messages under TIED_FROM were said in a round a person opened, the others in the one the question's instruction opened.
  const ties = new QuestionTies({
    message: async (_, messageId) => ({ round: Number(messageId) < TIED_FROM ? null : `round:${ROOM}:1:1`, sentAt: clock }),
    instruction: async () => "delivered",
    opened,
    failed: (error) => {
      throw error;
    }
  });
  const ringer = new RoomRinger({
    base: "/console/",
    read: async (chatId, messageId) => {
      const row = rows.get(`${chatId}:${messageId}`);
      const messages = Number(messageId) < TIED_FROM ? 1 : 0;
      const rounds = Promise.resolve([{ room: ROOM, agent: "agent-a", messages, instructions: 1, since: ROUND_SINCE }]);

      return row === undefined ? null : { ...row, chatId, messageId, whole: true, rounds };
    },
    title: async () => "Alpha Room",
    lookingAt: (chatId) => watchers.lookingAt(chatId, clock),
    lastLooked: (chatId) => watchers.lastLooked(chatId, clock),
    ties,
    ring: async (payloadFor, looking) => {
      const payload = payloadFor("desk");

      if (payload !== null) sent.push({ payload, looking: [...looking] });
      phone.push(payloadFor("phone"));

      return new Set(["desk", "phone"]);
    },
    now: () => clock,
    later: (run, ms) => {
      const wait = { at: clock + ms, run };

      waits.push(wait);

      return () => waits.splice(waits.indexOf(wait), 1);
    },
    failed: (error) => {
      throw error;
    }
  });

  return {
    ringer,
    watchers,
    ties,
    sent,
    phone,
    rows,
    now: () => clock,
    pass: async (ms) => {
      clock += ms;

      for (const wait of waits.filter((one) => one.at <= clock)) {
        waits.splice(waits.indexOf(wait), 1);
        wait.run();
      }

      // What came due runs to its end on answers already at hand.
      await new Promise((done) => setImmediate(done));
    }
  };
}

async function said(at: Bench, messageId: number, line: string, sender = "agent-a"): Promise<void> {
  at.rows.set(`${ROOM}:${messageId}`, { sender, line });
  await at.ringer.heard(ROOM, String(messageId), at.now());
}

describe("a room's notification", () => {
  test("names the room, then who said it and the first line, and opens the room", () => {
    const push = roomPush({ base: "/bmo/", chatId: ROOM, room: "Alpha Room", latest: { sender: "Alice", line: "I'm back" }, count: 1 });

    expect(push).toEqual({ kind: "room", title: "Alpha Room", body: wording("push.message.room_line", { sender: "Alice", line: "I'm back" }), url: `/bmo/rooms/${ROOM}`, tag: `room:${ROOM}` });
  });

  test("the room it opens stands under the base path the ringer is configured with", async () => {
    const at = bench();

    await said(at, 1, "one");
    await at.pass(ROOM_GATHER_MS);

    expect(at.sent.map((one) => one.payload.url)).toEqual([`/console/rooms/${ROOM}`]);
  });

  test("the first line with words in it is the line, and a voice message has none", () => {
    expect(firstLine({ text: "\n  first line\nsecond line" })).toBe("first line");
    expect(firstLine({ text: KO.line_84 })).toBeNull();
    expect(firstLine({ text: "[Voice 1:02:03] spoken words" })).toBeNull();
    expect(firstLine({ text: "  \n " })).toBeNull();
    expect(firstLine({ text: "[Voice] typed", literal: true })).toBe("[Voice] typed");
  });
});

describe("ringing a room", () => {
  test("an answer filed in parts rings once, carrying its last part and the count", async () => {
    const at = bench();

    await said(at, 1, "first part");
    await said(at, 2, "second part");
    // The same message named again by the stream's other word is not a second one.
    await at.ringer.heard(ROOM, "2", at.now());
    await at.pass(ROOM_GATHER_MS);

    expect(at.sent.map((one) => [one.payload.title, one.payload.body])).toEqual([[wording("push.title.room_bundled", { room: "Alpha Room", n: 2 }), wording("push.message.room_line", { sender: "agent-a", line: "second part" })]]);
  });

  test("what is not an agent's line, and what was said before listening began, rings nothing", async () => {
    const at = bench();

    await at.ringer.heard(ROOM, "9", at.now());
    at.rows.set(`${ROOM}:8`, { sender: "agent-a", line: "an old line" });
    await at.ringer.heard(ROOM, "8", at.now() - 1);
    await at.pass(ROOM_GATHER_MS);

    expect(at.sent).toHaveLength(0);
  });

  test("the count runs on until they look at the room, and starts again after", async () => {
    const at = bench();

    await said(at, 1, "one");
    await at.pass(ROOM_GATHER_MS);
    await said(at, 2, "two");
    await at.pass(ROOM_GATHER_MS);

    expect(at.sent.at(-1)?.payload.title).toBe(wording("push.title.room_bundled", { room: "Alpha Room", n: 2 }));

    at.watchers.report({ tab: "desk", user: "alice", chatId: ROOM, visible: true }, at.now());
    at.watchers.report({ tab: "desk", user: "alice", chatId: null, visible: true }, at.now() + 1);
    await at.pass(10);
    await said(at, 3, "three");
    await at.pass(ROOM_GATHER_MS);

    expect(at.sent.at(-1)?.payload.title).toBe("Alpha Room");
  });

  test("an hour of quiet starts the count again", async () => {
    const at = bench();

    await said(at, 1, "one");
    await at.pass(ROOM_GATHER_MS);
    await at.pass(ROOM_QUIET_MS + 1);
    await said(at, 2, "two");
    await at.pass(ROOM_GATHER_MS);

    expect(at.sent.at(-1)?.payload.title).toBe("Alpha Room");
  });

  test("an account with a visible tab on the room is passed over, and one hidden or elsewhere is not", async () => {
    const at = bench();

    at.watchers.report({ tab: "desk", user: "alice", chatId: ROOM, visible: true }, at.now());
    at.watchers.report({ tab: "phone", user: "guest", chatId: ROOM, visible: false }, at.now());
    at.watchers.report({ tab: "laptop", user: "qa-admin", chatId: -1009, visible: true }, at.now());
    await said(at, 1, "one");
    await at.pass(ROOM_GATHER_MS);

    expect(at.sent.map((one) => one.looking)).toEqual([["alice"]]);
  });
});

describe("a room a question has just rung about", () => {
  // The question reaches the phone alone: the desk refused the kind, or its sending failed.
  const asked = async (at: Bench) => await at.ties.ringQuestion({ room: ROOM, notice: NOTICE, createdAt: 1_000_000 }, async () => new Set(["phone"]));
  const body = (line: string) => wording("push.message.room_line", { sender: "agent-a", line });
  const bundled = (n: number) => wording("push.title.room_bundled", { room: "Alpha Room", n });
  const shown = (payloads: readonly (PushPayload | null)[]) => payloads.map((one) => one && [one.title, one.body]);

  test("rings at once for a line that is not about it, counted one", async () => {
    const at = bench();

    await asked(at);
    await at.pass(20_000);
    await said(at, 1, "something else");
    await at.pass(ROOM_GATHER_MS);

    expect(at.phone.map((one) => [one?.title, one?.body])).toEqual([["Alpha Room", body("something else")]]);
    expect(at.sent).toHaveLength(1);
  });

  test("rings its own line only where the question did not, however much later it is said", async () => {
    const at = bench();

    await asked(at);
    await at.pass(600_000);
    await said(at, TIED_FROM, "about the question");
    await at.pass(ROOM_GATHER_MS);

    expect(at.phone).toEqual([null]);
    expect(at.sent.map((one) => one.payload.body)).toEqual([body("about the question")]);
  });

  test("leaves its own line out of what is gathered with it, in the words and the count", async () => {
    const at = bench();

    await asked(at);
    await at.pass(20_000);
    await said(at, 1, "something else");
    await said(at, TIED_FROM, "about the question");
    await at.pass(ROOM_GATHER_MS);
    await said(at, 2, "one more");
    await at.pass(ROOM_GATHER_MS);

    expect(shown(at.phone)).toEqual([["Alpha Room", body("something else")], null, [bundled(2), body("one more")]]);
    expect(shown(at.sent.map((one) => one.payload))).toEqual([
      ["Alpha Room", body("something else")],
      [bundled(2), body("about the question")],
      [bundled(3), body("one more")]
    ]);
  });

  test("rings for a newer line while an older one waits, which never puts itself over it", async () => {
    // The waiting line proves to be about the question, then to be about something else.
    for (const [settled, phoneLast] of [[[NOTICE], null], [[41], [bundled(2), body("something else")]]] as const) {
      const round = Promise.withResolvers<number[]>();
      const at = bench(() => round.promise);

      await asked(at);
      await at.pass(20_000);
      await said(at, TIED_FROM, "an older line");
      await at.pass(ROOM_GATHER_MS);
      expect(at.phone).toEqual([]);

      await said(at, 1, "something else");
      await at.pass(ROOM_GATHER_MS);
      expect(shown(at.phone)).toEqual([["Alpha Room", body("something else")]]);

      round.resolve([...settled]);
      await at.pass(0);
      expect(shown(at.phone)).toEqual([["Alpha Room", body("something else")], phoneLast && [...phoneLast]]);
      expect(shown(at.sent.map((one) => one.payload))).toEqual([["Alpha Room", body("something else")], [bundled(2), body("something else")]]);
    }
  });

  test("puts no older line over a newer one though the room was looked at while it waited", async () => {
    const round = Promise.withResolvers<number[]>();
    const at = bench(() => round.promise);

    await asked(at);
    await at.pass(20_000);
    await said(at, TIED_FROM, "an older line");
    await at.pass(ROOM_GATHER_MS);
    await said(at, 1, "two");
    await said(at, 2, "three");
    await at.pass(ROOM_GATHER_MS);
    at.watchers.report({ tab: "desk", user: "alice", chatId: ROOM, visible: true }, at.now() + 1);
    at.watchers.report({ tab: "desk", user: "alice", chatId: null, visible: true }, at.now() + 2);
    await at.pass(10);
    round.resolve([41]);
    await at.pass(0);

    expect(shown(at.phone)).toEqual([[bundled(2), body("three")], [bundled(3), body("three")]]);
  });

  test("holds nothing said of something else for the line that waits beside it", async () => {
    const at = bench(async () => await new Promise(() => {}));

    await asked(at);
    await at.pass(20_000);
    await said(at, TIED_FROM, "a line that waits");
    await said(at, 1, "something else");
    await at.pass(ROOM_GATHER_MS);

    expect(shown(at.phone)).toEqual([["Alpha Room", body("something else")]]);
  });

  test("forgets what it left out as the count starts again", async () => {
    const at = bench();

    await asked(at);
    await at.pass(20_000);
    await said(at, TIED_FROM, "about the question");
    await at.pass(ROOM_GATHER_MS);
    await at.pass(ROOM_QUIET_MS + 1);
    await said(at, 1, "one");
    await said(at, 2, "two");
    await at.pass(ROOM_GATHER_MS);

    expect(at.phone.at(-1)?.title).toBe(bundled(2));
  });
});

describe("the tabs' reports", () => {
  test("a tab silent past its time, or gone, no longer looks at the room", () => {
    const watchers = new RoomWatchers(90_000);

    watchers.report({ tab: "desk", user: "alice", chatId: ROOM, visible: true }, 0);
    watchers.report({ tab: "phone", user: "guest", chatId: ROOM, visible: true }, 0);

    expect([...watchers.lookingAt(ROOM, 90_000)].sort()).toEqual(["alice", "guest"]);

    watchers.report({ tab: "phone", user: "guest", chatId: null, visible: false }, 10);

    expect([...watchers.lookingAt(ROOM, 90_000)]).toEqual(["alice"]);
    expect([...watchers.lookingAt(ROOM, 90_001)]).toEqual([]);
    // It was looked at, and when is kept after the tab is gone.
    expect(watchers.lastLooked(ROOM, 90_001)).toBe(0);
  });
});

