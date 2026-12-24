import { describe, expect, test } from "bun:test";

import { askedNotice, roomOfScope } from "../../../apps/web/server/utils/job";
import { liveRounds, loopMark, LoopWatch, QuestionTies } from "../../../apps/web/server/utils/question-tie";

import type { LiveRound, LoopMark, NoticeState, SaidLine, ToldQuestion } from "../../../apps/web/server/utils/question-tie";

// Which line of an agent's is about a question (docs/web.md, 「Notifications」): one said in the question's own room, in a
// round of that room its instruction alone opened and nothing else came into. Whatever cannot be read ties nothing, so
// it rings.

const ROOM = 101;
const ELSEWHERE = 202;
const NOTICE = 40;
const ASKED_AT = 1_000_000_000;
const ROUND = `round:${ROOM}:1000005000:1`;
const PHONE = new Set(["phone"]);
const QUESTION: ToldQuestion = { room: ROOM, notice: NOTICE, createdAt: ASKED_AT };

const second = (after: number): number => ASKED_AT / 1000 + after;

interface World {
  // The room the line was said in, and whether its loop did nothing but that room's work.
  chatId: number;
  whole: boolean;
  live: LiveRound[];
  round: string | null;
  saidAfter: number;
  state: NoticeState;
  // What each reading of the round's record answers, the last one over again.
  opened: (number[] | null)[];
  broken: "message" | "instruction" | "opened" | null;
}

const STANDING: World = {
  chatId: ROOM,
  whole: true,
  live: [{ room: ROOM, agent: "agent-a", messages: 0, instructions: 1, since: second(5) }],
  round: ROUND,
  saidAfter: 9,
  state: "delivered",
  opened: [[NOTICE]],
  broken: null
};

interface Waits {
  waitMs?: number;
  roundWaitMs?: number;
}

function ties(over: Partial<World> = {}, waits: Waits = {}) {
  const world = { ...STANDING, ...over };
  const asked: string[] = [];
  const failures: unknown[] = [];
  let readings = 0;

  const answer = async <T>(what: World["broken"], value: () => T): Promise<T> => {
    asked.push(what ?? "");
    if (world.broken === what) throw new Error(`the ${what} could not be read`);

    return value();
  };
  const standing = new QuestionTies({
    message: async () => await answer("message", () => ({ round: world.round, sentAt: ASKED_AT + world.saidAfter * 1000 })),
    instruction: async () => await answer("instruction", () => world.state),
    opened: async () => await answer("opened", () => world.opened[Math.min(readings++, world.opened.length - 1)] ?? null),
    failed: (error) => failures.push(error),
    roundLookMs: 1,
    ...waits
  });
  const line: SaidLine = { chatId: world.chatId, messageId: "1", whole: world.whole, rounds: Promise.resolve(world.live) };

  return { standing, line, asked, failures };
}

// The devices the line is left out on after the question reached the phone.
async function leftOut(over: Partial<World> = {}, question = QUESTION, waits: Waits = {}): Promise<string[]> {
  const { standing, line } = ties(over, waits);
  let out: string[] = [];

  await standing.ringQuestion(question, async () => PHONE);
  await standing.ringLines([line], async (devices) => {
    out = [...(devices.get(line) ?? [])];

    return new Set();
  });

  return out;
}

describe("a line about a question", () => {
  test("is one said in the round its instruction alone opened, however long that round goes on after it", async () => {
    expect(await leftOut()).toEqual(["phone"]);
    // The round ends between the two readings.
    expect(await leftOut({ opened: [null, [NOTICE]] })).toEqual(["phone"]);
    expect(await leftOut({ state: "handed", opened: [null, null, null, [NOTICE]] })).toEqual(["phone"]);
    // The wait for the round is not cut by the shorter one for the devices reached.
    expect(await leftOut({ state: "handed", opened: [...Array<null>(20).fill(null), [NOTICE]] }, QUESTION, { waitMs: 5 })).toEqual(["phone"]);
  });

  test("is none that its round said in another room", async () => {
    expect(await leftOut({ chatId: ELSEWHERE })).toEqual([]);
    expect(await leftOut({ chatId: ELSEWHERE, state: "handed", opened: [null, [NOTICE]] })).toEqual([]);
  });

  test("is none said in its own room by a round another room's words came into, under way or ended", async () => {
    expect(await leftOut({ whole: false })).toEqual([]);
    expect(await leftOut({ whole: false, state: "handed", opened: [null, [NOTICE]] })).toEqual([]);
  });

  test("is none of another agent's round, in another room or the same one, while its own is under way", async () => {
    const elsewhere = { chatId: ELSEWHERE, live: [{ ...STANDING.live[0]!, room: ELSEWHERE, agent: "agent-b" }], round: `round:${ELSEWHERE}:1000005000:1` };

    expect(await leftOut({ ...elsewhere, state: "handed", opened: [null, null, [41]] })).toEqual([]);
    expect(await leftOut({ live: [{ ...STANDING.live[0]!, agent: "agent-b" }], state: "handed", opened: [null, null, [41]] })).toEqual([]);
  });

  test("is none of a round a second instruction joined while it was under way", async () => {
    expect(await leftOut({ state: "handed", opened: [null, null, [NOTICE, 41]] })).toEqual([]);
  });

  test("is not told where the round does not end within its limit", async () => {
    expect(await leftOut({ state: "handed", opened: [null] }, QUESTION, { roundWaitMs: 20 })).toEqual([]);
  });

  test("is not told where the question's room is not known", async () => {
    expect(await leftOut({}, { ...QUESTION, room: null })).toEqual([]);
  });

  test("is none of a round that anything else opened", async () => {
    const [round] = STANDING.live;

    for (const over of [{ messages: 1 }, { instructions: 2 }, { since: second(-1) }, { since: second(9) }, { room: 303 }]) {
      expect(await leftOut({ live: [{ ...round!, ...over }] })).toEqual([]);
    }

    expect(await leftOut({ opened: [[41]] })).toEqual([]);
    expect(await leftOut({ opened: [[NOTICE, 41]] })).toEqual([]);
    // The instruction's own round has ended, and this one is not it.
    for (const state of ["delivered", "pending", null] as const) expect(await leftOut({ state, opened: [null] })).toEqual([]);
  });

  test("opened in the very second the question was asked still is one", async () => {
    expect(await leftOut({}, { ...QUESTION, createdAt: ASKED_AT + 5_999 })).toEqual(["phone"]);
    expect(await leftOut({}, { ...QUESTION, createdAt: ASKED_AT + 6_000 })).toEqual([]);
  });

  test("is not told where a reading fails or names no round", async () => {
    for (const broken of ["message", "instruction", "opened"] as const) expect(await leftOut({ broken, opened: [null, [NOTICE]] })).toEqual([]);

    expect(await leftOut({ round: null })).toEqual([]);
    expect(await leftOut({ live: [] })).toEqual([]);
  });

  test("asks the receiver nothing where its room, the live board or its loop rules it out", async () => {
    for (const over of [{ chatId: ELSEWHERE }, { live: [] }, { whole: false }]) {
      const { standing, line, asked } = ties(over);

      await standing.ringQuestion(QUESTION, async () => PHONE);
      await standing.ringLines([line], async () => PHONE);
      expect(asked).toEqual([]);
    }
  });
});

describe("a question and its line ringing at once", () => {
  test("the later waits for the earlier, whichever it is, and both end", async () => {
    for (const lineFirst of [true, false]) {
      const { standing, line } = ties();
      let heard: ReadonlySet<string> = new Set();
      let out: ReadonlySet<string> | undefined;
      const ringLine = async () =>
        await standing.ringLines([line], async (devices) => {
          out = devices.get(line);

          return PHONE;
        });
      const ringQuestion = async () =>
        await standing.ringQuestion(QUESTION, async (devices) => {
          heard = devices;

          return PHONE;
        });

      await Promise.all(lineFirst ? [ringLine(), ringQuestion()] : [ringQuestion(), ringLine()]);
      expect([heard, out]).toEqual(lineFirst ? [PHONE, new Set()] : [new Set(), PHONE]);
    }
  });

  test("a question whose sending never ends holds its line back no longer than the wait", async () => {
    const { standing, line, failures } = ties({}, { waitMs: 20 });
    let out: ReadonlySet<string> | undefined;

    void standing.ringQuestion(QUESTION, async () => await new Promise(() => {}));
    await standing.ringLines([line], async (devices) => {
      out = devices.get(line);

      return PHONE;
    });
    expect(out).toEqual(new Set());
    expect(failures).toHaveLength(1);
  });

  test("a question whose sending failed reached nothing", async () => {
    const { standing, line } = ties();
    let out: ReadonlySet<string> | undefined;

    await expect(standing.ringQuestion(QUESTION, async () => await Promise.reject(new Error("no device")))).rejects.toThrow("no device");
    await standing.ringLines([line], async (devices) => {
      out = devices.get(line);

      return PHONE;
    });
    expect(out).toEqual(new Set());
  });
});

describe("whether a loop did nothing but its room's work", () => {
  const SINCE = 5_000;
  const mark = (over: Partial<LoopMark> = {}): LoopMark => ({ room: ROOM, agent: "agent-a", on: true, since: SINCE, movedAt: SINCE, here: true, ...over });
  const whole = (marks: readonly LoopMark[]): boolean => {
    const loops = new LoopWatch();

    for (const one of marks) loops.heard(one);

    return loops.whole(ROOM, "agent-a");
  };

  test("is so of one heard from its start that was the room's all along, and of no other", () => {
    expect(whole([mark(), mark({ movedAt: SINCE + 1 })])).toBe(true);
    expect(whole([])).toBe(false);
    expect(whole([mark({ agent: "agent-b" }), mark({ room: ELSEWHERE })])).toBe(false);
    // Another room's words went in, and the loop came back to this room.
    expect(whole([mark(), mark({ here: false }), mark()])).toBe(false);
    // A loop handed again as the stream opens says nothing of what it did before.
    expect(whole([mark({ movedAt: SINCE + 1 }), mark({ movedAt: SINCE + 2 })])).toBe(false);
  });

  test("is told of each loop anew, and of none while two run", () => {
    expect(whole([mark(), mark({ on: false })])).toBe(false);
    expect(whole([mark({ here: false }), mark({ on: false }), mark({ since: 6_000, movedAt: 6_000 })])).toBe(true);
    expect(whole([mark(), mark({ since: 6_000, movedAt: 6_000 }), mark()])).toBe(false);
  });

  test("is forgotten as the stream opens again", () => {
    const loops = new LoopWatch();

    loops.heard(mark());
    loops.clear();
    expect(loops.whole(ROOM, "agent-a")).toBe(false);
    loops.heard(mark({ movedAt: SINCE + 1 }));
    expect(loops.whole(ROOM, "agent-a")).toBe(false);
  });

  test("is read off the receiver's loop events alone, one that does not say `here` not being the room's", () => {
    const event = { id: null, type: "loop", chatId: ROOM, speaker: { id: null, name: "agent-a" }, on: true, since: SINCE, movedAt: SINCE, here: true };

    expect(loopMark(event)).toEqual(mark());
    expect(loopMark({ ...event, here: undefined })).toEqual(mark({ here: false }));

    for (const other of [null, "loop", { ...event, type: "typing" }, { ...event, speaker: null }, { ...event, since: "5000" }]) expect(loopMark(other)).toBeNull();
  });
});

test("the live board gives the rounds that name their speaker, and leaves out whatever else it holds", () => {
  const round = { chatId: ROOM, messageId: null, messages: 0, instructions: 1, since: 7, speaker: { id: null, name: "agent-a" } };

  expect(liveRounds([round, { ...round, speaker: null }, { ...round, since: "7" }, null, "round"])).toEqual([
    { room: ROOM, agent: "agent-a", messages: 0, instructions: 1, since: 7 }
  ]);
});

test("a question's instruction is the number its asker kept, and none where that cannot be read", () => {
  expect(askedNotice('{"notice":40,"since":null,"wakes":0}')).toBe(40);

  for (const told of [null, "", "40", "null", "{}", '{"notice":"40"}', '{"notice":1.5}', "a notice"]) expect(askedNotice(told)).toBeNull();
});

test("a question's room is the number its scope spells, and none for any other scope", () => {
  expect(roomOfScope("-1001")).toBe(-1001);

  for (const scope of [null, undefined, "", "0", "1e3", "project:1", "99999999999999999999", 101]) expect(roomOfScope(scope)).toBeNull();
});
