import { describe, expect, test } from "bun:test";

import { PUSH_BODY_LIMIT } from "../../../apps/web/shared/config";
import { clipBody, isGone, readKinds } from "../../../apps/web/server/utils/push";
import {
  mayRing,
  QUESTION_RETRY_MOST_MS,
  QUESTION_RETRY_MS,
  QuestionRinger,
  questionPush,
  questionTtl,
  ringsFromThisServer,
  unrungQuestions
} from "../../../apps/web/server/utils/pushnews";

import { wording } from "../../../apps/web/shared/wording";

import { QuestionTies } from "../../../apps/web/server/utils/question-tie";

import type { AskedItem, AskedQuestion } from "../../../apps/web/server/utils/pushnews";
import type { SaidLine } from "../../../apps/web/server/utils/question-tie";
import type { JobQuestion, PushPayload } from "../../../apps/web/shared/types";
import { OWNER_ID as OWNER } from "../../support/ids";

// What the bot's news turns into, and what it never turns into. A notification is a line the
// owner reads on a locked screen: it carries what they asked for and where to go for the rest,
// and nothing of this machine.

function question(over: Partial<JobQuestion> = {}): JobQuestion {
  return {
    id: 7,
    todoId: 90,
    asker: "agent-a",
    answerer: null,
    question: "what should be the default",
    options: ["first", "second"],
    recommended: 0,
    recommendation: null,
    why: "it is a matter of taste",
    askedAt: 1_756_800_000,
    dueAt: 1_756_800_600,
    chosen: null,
    answer: null,
    pausedLeft: null,
    settledAt: null,
    settledBy: null,
    ...over
  };
}

describe("which news is worth ringing about", () => {
  test("an open question nobody has been told about", () => {
    expect(unrungQuestions([question()], new Set()).map((one) => one.id)).toEqual([7]);
  });

  test("a question already settled is not news, however lately it arrived", () => {
    expect(unrungQuestions([question({ settledAt: 1_756_800_100 })], new Set())).toHaveLength(0);
  });

  test("a question already rung about does not ring twice", () => {
    expect(unrungQuestions([question()], new Set([7]))).toHaveLength(0);
  });

  test("only what moves the queue or files words in a room is read for at all", () => {
    expect(mayRing("todo")).toBe(true);
    expect(mayRing("sent")).toBe(true);
    expect(mayRing("message")).toBe(true);
    // A run's own progress moves nothing anybody is told about, and it arrives constantly.
    expect(mayRing("run-progress")).toBe(false);
    expect(mayRing("live")).toBe(false);
  });
});

describe("what one notification says", () => {
  test("a question names its item and opens its card in the room it is answered in", () => {
    const push = questionPush("/bmo/", question(), OWNER);

    expect(push.kind).toBe("question");
    expect(push.title).toContain("#90");
    expect(push.body).toBe("what should be the default");
    expect(push.url).toBe(`/bmo/rooms/${OWNER}?question=7`);
    // One question is one thing, so a second push about it replaces the first.
    expect(push.tag).toBe("question:7");
  });

  test("a question asked with no item names itself by its own number", () => {
    const push = questionPush("/bmo/", question({ todoId: 0 }), null);

    expect(push.title).toBe(wording("push.title.question_unfiled", { id: 7 }));
    expect(push.url).toBe("/bmo/");
  });

  test("a console that does not know their room opens the item on the home page rather than guessing one", () => {
    expect(questionPush("/bmo/", question(), null).url).toBe("/bmo/?todo=90");
  });

  test("the place it opens stands under the base path the console is configured with", () => {
    expect(questionPush("/console/", question(), OWNER).url).toBe(`/console/rooms/${OWNER}?question=7`);
    expect(questionPush("/console/", question(), null).url).toBe("/console/?todo=90");
  });
});

describe("how long a push service holds a question's notification", () => {
  const now = 1_756_800_000_000;

  test("is the time the question has left, a minute at the least", () => {
    expect(questionTtl(question({ dueAt: 1_756_800_600 }), now)).toBe(600);
    expect(questionTtl(question({ dueAt: 1_756_800_010 }), now)).toBe(60);
    expect(questionTtl(question({ dueAt: 1_756_799_000 }), now)).toBe(60);
  });

  test("is a day where no due time runs", () => {
    expect(questionTtl(question({ dueAt: null }), now)).toBe(86_400);
    expect(questionTtl(question({ pausedLeft: 0 }), now)).toBe(86_400);
  });
});

// When the test question was asked, in epoch milliseconds.
const ASKED_AT_MS = 1_756_800_000_000;

// Two accounts answer questions, each in a room of its own; a third may answer none.
const ROOMS: Readonly<Record<string, number | null>> = { "account-a": 101, "account-b": 102 };

// The account whose items alone a login sees; the others see every item.
const BOARDS: Readonly<Record<string, number>> = { "account-b": 2 };

// What a reading answers: a value, its failure, or no answer ever.
const HANGS = "hangs";
type Reading<T> = T | Error | typeof HANGS;

async function answer<T>(reading: Reading<T>): Promise<T> {
  if (reading === HANGS) return await new Promise<never>(() => {});
  if (reading instanceof Error) throw reading;

  return reading;
}

// Each wait the ringer asked for is kept in `waits`, run by the test alone.
function ringer(
  readings: Reading<AskedQuestion[]>[],
  looking: Readonly<Record<number, string>> = {},
  rooms = ROOMS,
  item: Reading<AskedItem> = new Error("the item could not be read")
) {
  const rung: { login: string; payload: PushPayload; ttl: number }[] = [];
  const failures: unknown[] = [];
  // Every line is one said in the round the question's own instruction alone opened, which has ended.
  const ties = new QuestionTies({
    message: async () => ({ round: "round:101:1:1", sentAt: ASKED_AT_MS + 9_000 }),
    instruction: async () => "delivered",
    opened: async () => [40],
    failed: (error) => failures.push(error)
  });
  const waits: { ms: number; run: () => void; cancelled: boolean }[] = [];
  const loginReads: Reading<never>[] = [];
  let reading = 0;
  const questions = new QuestionRinger({
    base: "/bmo/",
    read: async () => await answer(readings[reading++] ?? []),
    item: async () => await answer(item),
    logins: async () => await answer(loginReads.shift() ?? ["account-a", "account-b", "account-c"]),
    hearer: async (login, addressee) => {
      if (addressee === HANGS) return await answer<never>(HANGS);

      return login in rooms ? { room: rooms[login] ?? null, board: BOARDS[login] ?? null } : null;
    },
    lookingAt: (room) => new Set(looking[room] === undefined ? [] : [looking[room]]),
    ring: async (payloadFor, login, ttl) => {
      const payload = payloadFor(`${login}-phone`);

      if (payload.tag === "question:11") return await answer<never>(HANGS);
      if (login === "account-b" && payload.tag === "question:9") throw new Error("the device could not be read");

      rung.push({ login, payload, ttl });

      return new Set(login === "account-b" && payload.tag === "question:10" ? [] : [`${login}-phone`]);
    },
    ties,
    now: () => ASKED_AT_MS,
    later: (run, ms) => {
      const wait = { ms, run, cancelled: false };

      waits.push(wait);

      return () => {
        wait.cancelled = true;
      };
    },
    failed: (error) => failures.push(error),
    limitMs: 5
  });

  return { questions, rung, failures, waits, loginReads, ties };
}

const asked = (over: Partial<JobQuestion> = {}): AskedQuestion => ({ question: question(over), addressee: null, putAt: ASKED_AT_MS - 1, told: { room: 101, notice: 40, createdAt: ASKED_AT_MS - 1 } });

// Lets what a reading or a wait started, on answers already at hand, run to its end.
const settled = async (): Promise<void> => await new Promise((done) => setImmediate(done));

describe("ringing the questions put to a person", () => {
  test("rings each once, at the room of each login that answers it, and nothing that already waited", async () => {
    const { questions, rung } = ringer([[asked()], [asked(), asked({ id: 8 })], [asked(), asked({ id: 8 })]]);

    await questions.heard();
    await settled();
    expect(rung).toEqual([]);

    await questions.heard();
    await questions.heard();
    await settled();
    expect(rung.map((one) => [one.login, one.payload.url])).toEqual([
      ["account-a", "/bmo/rooms/101?question=8"],
      ["account-b", "/bmo/rooms/102?question=8"]
    ]);
    expect(rung.map((one) => one.ttl)).toEqual([600, 600]);
    expect(rung[0]?.payload.title).toBe(wording("push.title.question", { id: 90 }));
  });

  test("passes over a login looking at the room it answers in, and no other", async () => {
    const { questions, rung } = ringer([[], [asked()]], { 101: "account-a", 102: "account-a" });

    await questions.heard();
    await questions.heard();
    await settled();
    expect(rung.map((one) => one.login)).toEqual(["account-b"]);
  });

  test("opens the question's item where a login's room is not known", async () => {
    const { questions, rung } = ringer([[], [asked()]], {}, { "account-a": null });

    await questions.heard();
    await questions.heard();
    await settled();
    expect(rung.map((one) => one.payload.url)).toEqual(["/bmo/?todo=90"]);
  });

  test("names the item's title to a login that may see the item, and its number alone to one that may not", async () => {
    const titles = async (account: string) => {
      const { questions, rung } = ringer([[], [asked()]], {}, ROOMS, { title: "Alpha item", labels: { account } });

      await questions.heard();
      await questions.heard();
      await settled();

      return rung.map((one) => one.payload.title);
    };
    const titled = wording("push.title.question_titled", { id: 90, title: "Alpha item" });

    expect(await titles("1")).toEqual([titled, wording("push.title.question", { id: 90 })]);
    expect(await titles("2")).toEqual([titled, titled]);
  });

  test("rings again for a question that was taken back and put to a person again", async () => {
    const { questions, rung } = ringer([[], [asked()], [], [asked()]], {}, { "account-a": 101 });

    for (let at = 0; at < 4; at += 1) await questions.heard();
    await settled();
    expect(rung).toHaveLength(2);
  });

  test("a login that could not be rung is told and keeps no other from being rung", async () => {
    const { questions, rung, failures } = ringer([[], [asked({ id: 9 }), asked({ id: 10 })]]);

    await questions.heard();
    await questions.heard();
    await settled();
    expect(failures).toHaveLength(1);
    expect(rung.map((one) => `${one.login} ${one.payload.tag}`)).toEqual([
      "account-a question:9",
      "account-a question:10",
      "account-b question:10"
    ]);
  });
});

// A line said in the round the test question's instruction opened.
const line: SaidLine = {
  chatId: 101,
  messageId: "1",
  whole: true,
  rounds: Promise.resolve([{ room: 101, agent: "agent-a", messages: 0, instructions: 1, since: ASKED_AT_MS / 1000 + 5 }])
};

describe("a question that is held up", () => {
  test("keeps no other from ringing, whether its hearer or its push never ends", async () => {
    for (const held of [{ ...asked(), addressee: HANGS }, asked({ id: 11 })]) {
      const { questions, rung } = ringer([[], [held, asked({ id: 8 })], [held, asked({ id: 8 }), asked({ id: 12 })]], {}, { "account-a": 101 });

      await questions.heard();
      await questions.heard();
      await settled();
      expect(rung.map((one) => one.payload.tag)).toEqual(["question:8"]);

      // Nor one that a later reading brings.
      await questions.heard();
      await settled();
      expect(rung.map((one) => one.payload.tag)).toEqual(["question:8", "question:12"]);
    }
  });

  test("by its item alone rings with the item's number", async () => {
    const { questions, ties, rung } = ringer([[], [asked()]], {}, { "account-a": 101 }, HANGS);

    await questions.heard();
    await questions.heard();
    // The line about it rings once the question has, which is once its item is given up.
    await ties.ringLines([line], async () => new Set());
    expect(rung.map((one) => one.payload.title)).toEqual([wording("push.title.question", { id: 90 })]);
  });
});

describe("a question and the agent's line about it", () => {
  test("the line is left out on the devices the question reached, and on none it failed on or did not reach", async () => {
    // The second login's device fails on question 9, and none is reached on question 10.
    for (const id of [9, 10]) {
      const { questions, ties } = ringer([[], [asked({ id })]]);
      let leftOut: ReadonlySet<string> | undefined;

      await questions.heard();
      await questions.heard();
      await ties.ringLines([line], async (devices) => {
        leftOut = devices.get(line);

        return new Set();
      });
      expect(leftOut).toEqual(new Set(["account-a-phone"]));
    }
  });

  test("the question is quiet on a device the line rang first, and rings on the others", async () => {
    const { questions, rung, ties } = ringer([[], [asked()]]);

    await questions.heard();
    await ties.ringLines([line], async () => new Set(["account-a-phone"]));
    await questions.heard();
    await settled();

    expect(rung.map((one) => [one.login, one.payload.tag, one.payload.quiet])).toEqual([
      ["account-a", "question:7", true],
      ["account-b", "question:7", undefined]
    ]);
  });
});

describe("a reading of the questions that failed", () => {
  const away = new Error("the job service is away");

  test("is made again by itself, and rings what came meanwhile", async () => {
    const { questions, rung, waits, failures } = ringer([[], away, [asked()]]);

    await questions.heard();
    await questions.heard();
    expect(rung).toEqual([]);
    expect(waits.map((one) => one.ms)).toEqual([QUESTION_RETRY_MS]);

    waits[0]?.run();
    await settled();
    expect(rung.map((one) => one.login)).toEqual(["account-a", "account-b"]);
    expect(failures).toEqual([away]);
  });

  test("being the first, takes for old only what was put to a person before the ringer started", async () => {
    const { questions, rung, waits } = ringer([away, [asked(), { ...asked({ id: 8 }), putAt: ASKED_AT_MS }]], {}, { "account-a": 101 });

    await questions.heard();
    waits[0]?.run();
    await settled();
    expect(rung.map((one) => one.payload.tag)).toEqual(["question:8"]);
  });

  test("on the logins to ring leaves the question to the next reading", async () => {
    const { questions, rung, waits, loginReads } = ringer([[], [asked()], [asked()]], {}, { "account-a": 101 });

    await questions.heard();
    loginReads.push(away);
    await questions.heard();
    expect(rung).toEqual([]);

    waits[0]?.run();
    await settled();
    expect(rung).toHaveLength(1);
  });

  test("by never ending is given up and made again, that of the logins too", async () => {
    const { questions, rung, waits, loginReads, failures } = ringer([[], HANGS, [asked()], [asked()]], {}, { "account-a": 101 });

    await questions.heard();
    await questions.heard();
    expect(waits.map((one) => one.ms)).toEqual([QUESTION_RETRY_MS]);

    loginReads.push(HANGS);
    waits[0]?.run();
    // What comes meanwhile waits for the reading under way, and is made once that one is given up.
    await questions.heard();
    await settled();
    expect(failures).toHaveLength(2);
    expect(rung.map((one) => one.payload.tag)).toEqual(["question:7"]);
  });

  test("waits longer each time up to a most, one wait at a time, and starts over once one succeeds", async () => {
    const { questions, waits } = ringer([away, away, away, away, away, [], away]);

    await questions.heard();
    // The stream's own word fails while a wait stands, and asks for no second one.
    await questions.heard();
    expect(waits).toHaveLength(1);

    for (let at = 0; at < 3; at += 1) {
      waits.at(-1)?.run();
      await settled();
    }

    expect(waits.map((one) => one.ms)).toEqual([QUESTION_RETRY_MS, 4_000, 8_000, QUESTION_RETRY_MOST_MS]);

    await questions.heard();
    expect(waits.at(-1)?.cancelled).toBe(true);

    await questions.heard();
    expect(waits.at(-1)?.ms).toBe(QUESTION_RETRY_MS);
  });

  test("is not made again once the ringer stopped", async () => {
    const standing = ringer([away, [asked()]]);

    await standing.questions.heard();
    standing.questions.stop();
    expect(standing.waits.map((one) => one.cancelled)).toEqual([true]);

    const underWay = ringer([away]);
    const reading = underWay.questions.heard();

    underWay.questions.stop();
    await reading;
    expect(underWay.waits).toEqual([]);
  });
});

describe("the line a notification carries", () => {
  test("reads as one line however many the report had", () => {
    expect(clipBody("first line\n\nsecond line\tthird")).toBe("first line second line third");
  });

  test("is cut where a platform would cut it anyway", () => {
    const long = clipBody("x".repeat(PUSH_BODY_LIMIT * 2));

    expect(long).toHaveLength(PUSH_BODY_LIMIT);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("a subscription a push service has given up on", () => {
  test("is one it says is gone, and nothing else", () => {
    expect(isGone(404)).toBe(true);
    expect(isGone(410)).toBe(true);
    // A service having a bad minute is not a device to forget.
    expect(isGone(429)).toBe(false);
    expect(isGone(500)).toBe(false);
    expect(isGone(201)).toBe(false);
  });
});

describe("the kinds a device asked for", () => {
  test("are read back as they were stored", () => {
    expect(readKinds("question,room")).toEqual(["question", "room"]);
  });

  test("drop a kind this console no longer knows rather than sending to nobody", () => {
    expect(readKinds("question,weather,room")).toEqual(["question", "room"]);
  });

  test("a device that asked for nothing hears nothing", () => {
    expect(readKinds("")).toEqual([]);
  });
});

// The ringing is a plugin, so it is one per console server, and every console server up reads the
// same one stream from the bot. Two of them ring twice for one event, and a second one is the
// ordinary case rather than a rare one: the deployed console is always up and anybody working on
// the console has one of their own beside it.
describe("which console server rings", () => {
  // Only a plain yes to "is this a development server" stops the ringing: a runtime that does not answer rings,
  // and nothing a developer says quietens the deployed console.
  test("a console served from a build rings, which is the deployed one", () => {
    const cases: [unknown, string | undefined, boolean][] = [
      [false, undefined, true],
      [true, undefined, false],
      [true, "", false],
      [true, "0", false],
      [true, "no", false],
      [false, "0", true],
      [false, "", true],
      [false, "1", true],
      [undefined, undefined, true],
      [null, undefined, true],
      ["true", undefined, true],
      [1, undefined, true],
      [true, "1", true],
      [true, "true", true],
      [true, "TRUE", true],
      [true, " yes ", true]
    ];

    for (const [fromSource, said, rings] of cases) expect(ringsFromThisServer(fromSource, said)).toBe(rings);
  });

});
