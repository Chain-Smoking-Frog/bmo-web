import { describe, expect, test } from "bun:test";

import { askedNotice } from "../../../apps/web/server/utils/job";
import { liveRounds, QuestionTies } from "../../../apps/web/server/utils/question-tie";

import type { LiveRound, NoticeState, SaidLine } from "../../../apps/web/server/utils/question-tie";

// Which line of an agent's is about a question (docs/web.md, 「Notifications」): one said in a round the question's own
// instruction alone opened. Whatever cannot be read ties nothing, so it rings.

const ROOM = 101;
const NOTICE = 40;
const ASKED_AT = 1_000_000_000;
const ROUND = `round:${ROOM}:1000005000:1`;
const PHONE = new Set(["phone"]);

const second = (after: number): number => ASKED_AT / 1000 + after;

interface World {
  live: LiveRound[];
  round: string | null;
  saidAfter: number;
  state: NoticeState;
  // What each reading of the round's record answers, the last one over again.
  opened: (number[] | null)[];
  broken: "message" | "instruction" | "opened" | null;
}

const STANDING: World = {
  live: [{ room: ROOM, agent: "agent-a", messages: 0, instructions: 1, since: second(5) }],
  round: ROUND,
  saidAfter: 9,
  state: "handed",
  opened: [null],
  broken: null
};

function ties(over: Partial<World> = {}, waitMs?: number) {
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
    waitMs
  });
  const line: SaidLine = { chatId: ROOM, messageId: "1", rounds: Promise.resolve(world.live) };

  return { standing, line, asked, failures };
}

// The devices the line is left out on after the question reached the phone.
async function leftOut(over: Partial<World> = {}, question = { notice: NOTICE, createdAt: ASKED_AT }): Promise<string[]> {
  const { standing, line } = ties(over);
  let out: string[] = [];

  await standing.ringQuestion(question, async () => PHONE);
  await standing.ringLines([line], async (devices) => {
    out = [...(devices.get(line) ?? [])];

    return new Set();
  });

  return out;
}

describe("a line about a question", () => {
  test("is one said in the round its instruction alone opened, under way or ended", async () => {
    expect(await leftOut()).toEqual(["phone"]);
    expect(await leftOut({ state: "delivered", opened: [[NOTICE]] })).toEqual(["phone"]);
    // The round ends between the two readings.
    expect(await leftOut({ state: "delivered", opened: [null, [NOTICE]] })).toEqual(["phone"]);
  });

  test("is one that round said in another room", async () => {
    const { standing } = ties();
    const elsewhere: SaidLine = { chatId: 202, messageId: "1", rounds: Promise.resolve(STANDING.live) };
    let out: ReadonlySet<string> | undefined;

    await standing.ringQuestion({ notice: NOTICE, createdAt: ASKED_AT }, async () => PHONE);
    await standing.ringLines([elsewhere], async (devices) => {
      out = devices.get(elsewhere);

      return new Set();
    });
    expect(out).toEqual(PHONE);
  });

  test("is none of a round that anything else opened", async () => {
    const [round] = STANDING.live;

    for (const over of [{ messages: 1 }, { instructions: 2 }, { since: second(-1) }, { since: second(9) }, { room: 303 }]) {
      expect(await leftOut({ live: [{ ...round!, ...over }] })).toEqual([]);
    }

    expect(await leftOut({ opened: [[41]] })).toEqual([]);
    expect(await leftOut({ opened: [[NOTICE, 41]] })).toEqual([]);
    // The instruction's own round has ended, and this one is not it.
    expect(await leftOut({ state: "delivered" })).toEqual([]);
    expect(await leftOut({ state: "pending" })).toEqual([]);
    expect(await leftOut({ state: null })).toEqual([]);
  });

  test("opened in the very second the question was asked still is one", async () => {
    expect(await leftOut({}, { notice: NOTICE, createdAt: ASKED_AT + 5_999 })).toEqual(["phone"]);
    expect(await leftOut({}, { notice: NOTICE, createdAt: ASKED_AT + 6_000 })).toEqual([]);
  });

  test("is not told where a reading fails or names no round", async () => {
    for (const broken of ["message", "instruction", "opened"] as const) expect(await leftOut({ broken })).toEqual([]);

    expect(await leftOut({ round: null })).toEqual([]);
    expect(await leftOut({ live: [] })).toEqual([]);
  });

  test("asks the receiver nothing where the live board rules it out", async () => {
    const { standing, line, asked } = ties({ live: [] });

    await standing.ringQuestion({ notice: NOTICE, createdAt: ASKED_AT }, async () => PHONE);
    await standing.ringLines([line], async () => PHONE);
    expect(asked).toEqual([]);
  });
});

describe("a question and its line ringing at once", () => {
  const question = { notice: NOTICE, createdAt: ASKED_AT };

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
        await standing.ringQuestion(question, async (devices) => {
          heard = devices;

          return PHONE;
        });

      await Promise.all(lineFirst ? [ringLine(), ringQuestion()] : [ringQuestion(), ringLine()]);
      expect([heard, out]).toEqual(lineFirst ? [PHONE, new Set()] : [new Set(), PHONE]);
    }
  });

  test("a question whose sending never ends holds its line back no longer than the wait", async () => {
    const { standing, line, failures } = ties({}, 20);
    let out: ReadonlySet<string> | undefined;

    void standing.ringQuestion(question, async () => await new Promise(() => {}));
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

    await expect(standing.ringQuestion(question, async () => await Promise.reject(new Error("no device")))).rejects.toThrow("no device");
    await standing.ringLines([line], async (devices) => {
      out = devices.get(line);

      return PHONE;
    });
    expect(out).toEqual(new Set());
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
