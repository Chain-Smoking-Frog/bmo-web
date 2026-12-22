import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";

import { LiveTalk, serviceFailureText, SINCE_MARGIN_MS } from "../../../apps/web/app/domain/live-talk";
import { linesOf, microphoneAsked, microphoneSettings, talkPlayer, talkRoad } from "../../../apps/web/app/domain/live-talk-device";

import type { Captions, EarHandlers, LiveState, LiveTimes, TalkFailure, TalkRoad } from "../../../apps/web/app/domain/live-talk";
import type { LiveTalkLine } from "../../../apps/web/shared/live-talk";

// A live talk's states, its barge-in and its times (docs/web.md, 「Live talk」), with the ears, the road and the player
// standing in.

globalsRestoredAfter(["$fetch"]);

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 50; turn++) await Promise.resolve();
};

// Lines handed over as the test sends them.
function channel() {
  const held: (LiveTalkLine | null)[] = [];
  let wake: (() => void) | null = null;

  return {
    send(line: LiveTalkLine | null): void {
      held.push(line);
      wake?.();
    },
    async *lines(): AsyncGenerator<LiveTalkLine> {
      for (;;) {
        while (held.length === 0) await new Promise<void>((done) => (wake = done));

        const line = held.shift()!;

        if (line === null) return;

        yield line;
      }
    }
  };
}

const sound = (index: number): LiveTalkLine => ({ type: "sound", index, data: btoa("\u0001\u0000") });
const heard = (messageId: string | null, text = "hello"): LiveTalkLine => ({ type: "heard", messageId, text, speaker: null, unknown: null });
const ended = (answerId: string | null, handed = false): LiveTalkLine => ({ type: "ended", answerId, handed });
const failed = (handed: boolean, answerId: string | null = null): LiveTalkLine => ({ type: "failed", code: "slow", handed, answerId });
const timing: LiveTalkLine = { type: "timing", hearMs: 100, heardMs: 120, wordsMs: 200, sentenceMs: 300, voiceMs: 400, serverMs: 900, speech: null };

function talk() {
  let ears!: EarHandlers;
  let clock = 1_000_000;
  const states: LiveState[] = [];
  const times: LiveTimes[] = [];
  const captions: Captions[] = [];
  const failures: TalkFailure[] = [];
  const reasons: (string | undefined)[] = [];
  const thresholds: boolean[] = [];
  const cuts: [string, string][] = [];
  const turns: { since: number; over: boolean; signal: AbortSignal; feed: ReturnType<typeof channel> }[] = [];
  // Whether the player's sound is held.
  let held = false;
  const speeches: { messageId: string; signal: AbortSignal; feed: ReturnType<typeof channel> }[] = [];
  const others = new Set<string>();
  const played: string[] = [];
  const closed: string[] = [];
  let drain: (() => void) | null = null;
  let playing = false;

  const road: TalkRoad = {
    async turn(_recording, since, over, signal) {
      const feed = channel();

      turns.push({ since, over, signal, feed });

      return feed.lines();
    },
    async speech(messageId, signal) {
      if (others.has(messageId)) return null;

      const feed = channel();

      speeches.push({ messageId, signal, feed });

      return feed.lines();
    },
    async cut(messageId, text) {
      cuts.push([messageId, text]);

      return "900";
    }
  };
  const one = new LiveTalk({
    async open(handlers) {
      ears = handlers;

      return {
        ears: { speaking: (on) => thresholds.push(on), close: () => closed.push("ears") },
        player: {
          play: (_sentence, text) => {
            played.push(text);
            playing = true;

            return 50;
          },
          drained: async () => {
            if (playing) await new Promise<void>((done) => (drain = done));
          },
          hush: () => void (held = true),
          resume: () => void (held = false),
          stop: () => {
            held = false;
            playing = false;
            drain?.();

            return [...new Set(played)];
          },
          close: () => closed.push("player")
        }
      };
    },
    road,
    now: () => clock,
    changed: (state) => states.push(state),
    timed: (next) => times.push(next),
    caption: (next) => captions.push(next),
    failed: (what, _error, reason) => {
      failures.push(what);
      reasons.push(reason);
    }
  });

  return {
    one,
    states,
    times,
    captions,
    failures,
    reasons,
    thresholds,
    cuts,
    turns,
    speeches,
    others,
    closed,
    held: () => held,
    started: () => ears.started(),
    spoke: (silentMs = 600, speechMs = 900, judgeMs: number | null = null) => ears.ended(new Blob(), { silentMs, speechMs, judgeMs }),
    dropped: () => ears.dropped(),
    pass: (ms: number) => (clock += ms),
    async drained() {
      playing = false;
      drain?.();
      await settle();
    },
    async send(line: LiveTalkLine | null, feed = turns.at(-1)!.feed) {
      feed.send(line);
      await settle();
    }
  };
}

async function sounding(t: ReturnType<typeof talk>, messageId = "10") {
  await t.one.start();
  t.spoke();
  await settle();
  await t.send(heard(messageId));
  await t.send({ type: "sentence", index: 0, text: "First one." });
  await t.send(sound(0));
}

describe("a live talk's turn", () => {
  test("goes from listening to thinking to speaking and back", async () => {
    const t = talk();

    await t.one.start();
    expect(t.one.state).toBe("listening");

    t.spoke();
    await settle();
    expect(t.one.state).toBe("thinking");
    expect(t.turns[0]!.since).toBe(1_000_000 - SINCE_MARGIN_MS);

    await t.send(heard("10"));
    await t.send({ type: "sentence", index: 0, text: "First one." });
    await t.send(sound(0));
    expect(t.one.state).toBe("speaking");
    expect(t.thresholds.at(-1)).toBe(true);

    await t.send(ended("11"));
    await t.send(null);
    expect(t.one.state).toBe("speaking");

    await t.drained();
    expect(t.one.state).toBe("listening");
    expect(t.thresholds.at(-1)).toBe(false);
    expect(t.states).toEqual(["listening", "thinking", "speaking", "listening"]);
  });

  test("is timed from the end of speech to the first sound, its parts adding up", async () => {
    const t = talk();

    await t.one.start();
    t.spoke(610, 900, 80);
    await settle();
    t.pass(150);
    await t.send(heard("10"));
    t.pass(800);
    await t.send(timing);
    await t.send({ type: "sentence", index: 0, text: "First one." });
    await t.send(sound(0));

    const [times] = t.times;

    expect(times).toEqual({ silenceMs: 610, judgeMs: 80, hearMs: 150, sentenceMs: 300, voiceMs: 400, playMs: 150, totalMs: 1610, messageId: "10" });
    expect(times!.silenceMs + times!.hearMs + times!.sentenceMs + times!.voiceMs + times!.playMs).toBe(times!.totalMs);
  });

  test("tells a failure that was not handed on, and says nothing of one that was", async () => {
    const t = talk();

    await t.one.start();
    t.spoke();
    await settle();
    await t.send(failed(false));
    await t.send(null);
    expect(t.failures).toEqual(["answer"]);
    expect(t.one.state).toBe("listening");

    t.spoke();
    await settle();
    await t.send(heard("10"));
    await t.send(failed(true));
    await t.send(null);
    expect(t.failures).toEqual(["answer"]);
    expect(t.one.state).toBe("listening");
  });
});

describe("a chosen speech service's failure", () => {
  test("is passed on with its reason, a handed turn's too", async () => {
    const t = talk();

    await t.one.start();
    t.spoke();
    await settle();
    await t.send({ type: "failed", code: "unheard", handed: false, answerId: null, reason: "service-slow" });
    await t.send(null);
    t.spoke();
    await settle();
    await t.send(heard("10"));
    await t.send({ type: "failed", code: "voice", handed: true, answerId: null, reason: "service-key-refused" });
    await t.send(null);

    expect([t.failures, t.reasons]).toEqual([["answer", "voice"], ["service-slow", "service-key-refused"]]);
  });

  test("names the side that failed, and leaves any other code to the talk's own sentence", () => {
    const said = (key: string, params?: Record<string, unknown>): string => (params === undefined ? key : `${key}:${String(params.side)}`);

    expect(serviceFailureText(said, "answer", "service-key-refused")).toBe("room.error.live_service.key_refused:room.error.live_service.hearing");
    expect(serviceFailureText(said, "voice", "service-gone")).toBe("room.error.live_service.gone:room.error.live_service.voice");
    expect(serviceFailureText(said, "voice", "bad-request")).toBeNull();
    expect(serviceFailureText(said, "answer", undefined)).toBeNull();
  });
});

// A voice over the thinking or sounding agent, said to its end.
async function over(t: ReturnType<typeof talk>, speechMs = 900) {
  t.started();
  t.spoke(600, speechMs);
  await settle();
}

describe("the words a talk shows", () => {
  test("are the person's as heard and the agent's sentence by sentence, gone with the talk", async () => {
    const t = talk();

    await sounding(t);
    await t.send({ type: "sentence", index: 1, text: "Second one." });
    expect(t.captions.at(-1)).toEqual({ person: "hello", agent: "First one. Second one." });

    t.one.stop();
    expect(t.captions.at(-1)).toEqual({ person: "", agent: "" });
  });

  test("take the person's line as soon as words over the agent are kept, the agent's left standing", async () => {
    const t = talk();

    await sounding(t);
    await over(t);
    await t.send(heard(null, "unkept"));
    expect(t.captions.at(-1)).toEqual({ person: "hello", agent: "First one." });

    await over(t);
    await t.send(heard("20", "wait"));
    expect(t.captions.at(-1)).toEqual({ person: "wait", agent: "First one." });
  });
});

describe("speaking over the agent", () => {
  test("holds the sound, and words of their own stop it, keep what was heard and take its place", async () => {
    const t = talk();

    await sounding(t);
    t.started();
    await settle();
    expect(t.held()).toBe(true);
    expect(t.thresholds.at(-1)).toBe(false);
    expect(t.one.state).toBe("speaking");
    expect(t.turns[0]!.signal.aborted).toBe(false);

    t.spoke();
    await settle();
    expect(t.turns[1]!.over).toBe(true);
    expect(t.cuts).toEqual([]);

    await t.send(heard("20"));
    expect(t.turns[0]!.signal.aborted).toBe(false);
    expect(t.held()).toBe(true);

    await t.send({ type: "words", text: "Second one." });
    expect(t.turns[0]!.signal.aborted).toBe(true);
    expect(t.cuts).toEqual([["10", "First one."]]);
    expect(t.held()).toBe(false);
    expect(t.one.state).toBe("thinking");

    await t.send({ type: "sentence", index: 0, text: "Second one." });
    await t.send(sound(0));
    expect(t.one.state).toBe("speaking");
  });

  test("a sound too short to be words, or none at all, lets the answer go on with nothing sent", async () => {
    const t = talk();

    await sounding(t);
    await over(t, 300);
    expect(t.held()).toBe(false);
    expect(t.thresholds.at(-1)).toBe(true);

    t.started();
    t.dropped();
    expect(t.held()).toBe(false);
    expect(t.turns).toHaveLength(1);
    expect(t.one.state).toBe("speaking");
  });

  test("words that take no turn let the answer go on uncut", async () => {
    const t = talk();

    await sounding(t);
    await over(t);
    await t.send(heard(null));
    await t.send(ended(null));
    await t.send(null);

    expect(t.held()).toBe(false);
    expect(t.cuts).toEqual([]);
    expect(t.turns[0]!.signal.aborted).toBe(false);
    expect(t.one.state).toBe("speaking");

    await t.send(ended("11"), t.turns[0]!.feed);
    await t.send(null, t.turns[0]!.feed);
    await t.drained();
    expect(t.one.state).toBe("listening");
  });

  test("a second voice before the first is heard waits for it, and the answer stays held until then", async () => {
    const t = talk();

    await sounding(t);
    await over(t);
    await over(t);
    expect(t.turns).toHaveLength(2);

    await t.send(heard(null));
    expect(t.turns).toHaveLength(3);
    expect(t.held()).toBe(true);

    await t.send(heard(null));
    expect(t.held()).toBe(false);
    expect(t.cuts).toEqual([]);
  });

  test("turning off lets go what was heard and not yet answered", async () => {
    const t = talk();

    await sounding(t);
    await over(t);
    await t.send(heard("20"));
    t.one.stop();
    await settle();

    expect(t.turns[1]!.signal.aborted).toBe(true);
    expect(t.cuts).toEqual([
      ["20", ""],
      ["10", "First one."]
    ]);
  });

  test("turning off mid-answer cuts it and closes the microphone and the sound", async () => {
    const t = talk();

    await sounding(t);
    t.one.stop();
    await settle();

    expect(t.cuts).toEqual([["10", "First one."]]);
    expect(t.turns[0]!.signal.aborted).toBe(true);
    expect(t.closed).toEqual(["ears", "player"]);
    expect(t.one.state).toBe("off");
  });
});

// The first turn heard and its answer still to come.
async function thinking(t: ReturnType<typeof talk>) {
  await t.one.start();
  t.spoke();
  await settle();
  await t.send(heard("10"));
}

describe("speaking while the agent thinks", () => {
  test("leaves the pending answer to be played, held while the voice goes on", async () => {
    const t = talk();

    await thinking(t);
    t.started();
    expect(t.one.state).toBe("thinking");
    expect(t.held()).toBe(false);

    await t.send({ type: "sentence", index: 0, text: "First one." });
    await t.send(sound(0));
    expect(t.one.state).toBe("speaking");
    expect(t.held()).toBe(true);
    expect(t.turns[0]!.signal.aborted).toBe(false);
    // The voice under way is asked no more than when it began.
    expect(t.thresholds.at(-1)).toBe(false);

    t.spoke(600, 300);
    await settle();
    await t.send(heard(null));
    expect(t.held()).toBe(false);
    expect(t.thresholds.at(-1)).toBe(true);
    expect(t.cuts).toEqual([]);
  });

  test("a short voice is taken as words, no sound of the agent's being there to leak", async () => {
    const t = talk();

    await thinking(t);
    await over(t, 300);

    expect(t.turns).toHaveLength(2);
    expect(t.turns[1]!.over).toBe(true);
  });

  test("takes the person's line as soon as the words are kept, the answer still to come", async () => {
    const t = talk();

    await thinking(t);
    await over(t);
    await t.send(heard("20", "wait"));

    expect(t.one.state).toBe("thinking");
    expect(t.captions.at(-1)).toEqual({ person: "wait", agent: "" });
  });

  test("a newer turn that is answered breaks into the older one", async () => {
    const t = talk();

    await thinking(t);
    await over(t);
    expect(t.turns[1]!.over).toBe(true);

    await t.send(heard("20"));
    expect(t.turns[0]!.signal.aborted).toBe(false);

    await t.send({ type: "words", text: "Second one." });
    expect(t.turns[0]!.signal.aborted).toBe(true);
    expect(t.cuts).toEqual([["10", ""]]);

    await t.send({ type: "sentence", index: 0, text: "Second one." });
    await t.send(sound(0));
    expect(t.one.state).toBe("speaking");
    expect(t.captions.at(-1)).toEqual({ person: "hello", agent: "Second one." });
  });

  test("a passed newer turn leaves the older answer standing", async () => {
    const t = talk();

    await thinking(t);
    await over(t);
    await t.send(heard("20"));
    await t.send(ended(null));
    await t.send(null);
    expect(t.one.state).toBe("thinking");
    expect(t.turns[0]!.signal.aborted).toBe(false);
    expect(t.cuts).toEqual([]);

    await t.send({ type: "sentence", index: 0, text: "First one." }, t.turns[0]!.feed);
    await t.send(sound(0), t.turns[0]!.feed);
    expect(t.one.state).toBe("speaking");
  });

  test("a newer turn still unanswered outlives the older one and a further voice", async () => {
    const t = talk();

    await thinking(t);
    await over(t);
    await t.send(heard("20"));
    await t.send(ended(null), t.turns[0]!.feed);
    await t.send(null, t.turns[0]!.feed);
    expect(t.one.state).toBe("thinking");

    t.started();
    t.dropped();
    expect(t.turns[1]!.signal.aborted).toBe(false);
    expect(t.one.state).toBe("thinking");

    await t.send(ended(null));
    await t.send(null);
    expect(t.one.state).toBe("listening");
    expect(t.cuts).toEqual([]);
  });

  test("an answered turn lets go an earlier one heard and not yet answered", async () => {
    const t = talk();

    await thinking(t);
    await over(t);
    await t.send(heard("20"));
    await over(t);
    await t.send(heard("30"));
    await t.send({ type: "words", text: "Third one." });

    expect(t.turns.map((one) => one.signal.aborted)).toEqual([true, true, false]);
    expect(t.cuts).toEqual([
      ["20", ""],
      ["10", ""]
    ]);
  });

  test("the words of a newer turn wait for the older one's to be kept", async () => {
    const t = talk();

    await t.one.start();
    t.spoke();
    await settle();
    await over(t);
    expect(t.turns).toHaveLength(1);

    await t.send(heard("10"), t.turns[0]!.feed);
    expect(t.turns).toHaveLength(2);
    expect(t.turns[0]!.signal.aborted).toBe(false);
  });
});

describe("an agent message no turn handed on", () => {
  const said = (messageId: string, extra: { thinking?: boolean; notice?: boolean } = {}) => ({ messageId, agent: true, sentAt: 5_000, ...extra });

  test("is read aloud once the sound has ended, and once only", async () => {
    const t = talk();

    t.one.heard([said("1")]);
    await sounding(t);
    await t.send(ended("11"));
    await t.send(null);
    t.one.heard([said("1"), said("2")]);
    await settle();
    expect(t.speeches).toHaveLength(0);

    await t.drained();
    expect(t.speeches.map((one) => one.messageId)).toEqual(["2"]);

    await t.send(ended(null), t.speeches[0]!.feed);
    await t.send(null, t.speeches[0]!.feed);
    await t.drained();
    t.one.heard([said("1"), said("2")]);
    await settle();
    expect(t.speeches).toHaveLength(1);
  });

  test("is not read where it is the turn's own answer, a cut turn's answer, one from before the talk or a progress line", async () => {
    const t = talk();

    t.one.heard([said("1")]);
    await sounding(t);
    await t.send(ended("11"));
    await t.send(null);
    await t.drained();
    t.one.heard([said("1"), said("11"), said("3", { thinking: true }), said("4", { notice: true })]);
    await settle();
    expect(t.speeches).toHaveLength(0);

    await over(t);
    t.one.heard([said("1"), said("11"), said("900")]);
    await settle();
    expect(t.speeches).toHaveLength(0);
  });

  test("is not read where it is the answer of a turn cut off", async () => {
    const t = talk();

    t.one.heard([said("1")]);
    await sounding(t);
    await over(t);
    await t.send(heard("20"));
    await t.send({ type: "words", text: "Second one." });
    expect(t.cuts).toHaveLength(1);
    await t.send(ended("21"));
    await t.send(null);
    t.one.heard([said("1"), said("900"), said("21")]);
    await settle();
    await t.drained();
    expect(t.speeches).toHaveLength(0);
  });
});

describe("a turn handed to the agent's own round", () => {
  const said = (messageId: string, agent = true, sentAt = 1_000) => ({ messageId, agent, sentAt });

  // The handed turn's own words, which the answer comes after.
  const asked = said("10", false, 2_000);

  async function handed(t: ReturnType<typeof talk>) {
    await sounding(t);
    await t.send({ type: "handed", request: "look it up" });
    await t.send(ended("11", true));
    await t.send(null);
    await t.drained();
  }

  test("is listened through until the answer comes, which is then read aloud once", async () => {
    const t = talk();

    t.one.heard([said("5", true, 1_970)]);
    await handed(t);
    expect(t.one.state).toBe("listening");

    // Neither the turn's own answer, a person's words nor an older message is the answer.
    t.one.heard([said("5", true, 1_970), asked, said("11", true, 2_000), said("12", false, 2_001)]);
    await settle();
    expect(t.speeches).toHaveLength(0);

    t.others.add("13");
    t.one.heard([asked, said("13", true, 2_005)]);
    await settle();
    t.one.heard([asked, said("13", true, 2_005), said("14", true, 2_006)]);
    await settle();
    expect(t.speeches.map((one) => one.messageId)).toEqual(["14"]);

    const feed = t.speeches[0]!.feed;

    await t.send({ type: "sentence", index: 0, text: "Found it." }, feed);
    await t.send(sound(0), feed);
    expect(t.one.state).toBe("speaking");
    // An answer read off the room takes the agent's line from what was said when it was handed on.
    expect(t.captions.at(-1)).toEqual({ person: "hello", agent: "Found it." });
    await t.send(ended(null), feed);
    await t.send(null, feed);
    await t.drained();
    expect(t.one.state).toBe("listening");

    t.one.heard([asked, said("14", true, 2_006), said("15", true, 2_007)]);
    await settle();
    // Message 14 is not read again; 15 is a new one no turn handed on.
    expect(t.speeches.map((one) => one.messageId)).toEqual(["14", "15"]);
  });

  test("that sounded nothing is timed to the first sound of its answer, its parts adding up", async () => {
    const t = talk();

    await t.one.start();
    t.spoke(610, 900, 80);
    await settle();
    t.pass(150);
    await t.send(heard("10"));
    await t.send({ type: "handed", request: "hello" });
    await t.send(ended(null, true));
    await t.send(null);
    expect(t.times).toEqual([]);

    t.pass(2_000);
    t.one.heard([asked, said("14", true, 2_006)]);
    await settle();
    t.pass(300);
    await t.send(sound(0), t.speeches[0]!.feed);
    await t.send(sound(0), t.speeches[0]!.feed);

    expect(t.times).toEqual([{ silenceMs: 610, judgeMs: 80, hearMs: 150, sentenceMs: 2_000, voiceMs: 300, playMs: 50, totalMs: 3_110, messageId: "10" }]);
  });

  test("that sounded nothing is not timed by an answer to words before its own", async () => {
    const t = talk();

    await t.one.start();

    for (const id of ["9", "10"]) {
      t.spoke();
      await settle();
      await t.send(heard(id));
      await t.send(ended(null, true));
      await t.send(null);
    }

    t.one.heard([said("9", false, 1_000), said("14", true, 1_500), asked]);
    await settle();
    await t.send(sound(0), t.speeches[0]!.feed);
    expect(t.times).toEqual([]);
  });

  test("waits for the person to finish speaking before reading", async () => {
    const t = talk();

    await handed(t);
    t.started();
    t.one.heard([asked, said("14", true, 2_006)]);
    await settle();
    expect(t.speeches).toHaveLength(0);
    expect(t.one.state).toBe("listening");
  });

  test("leaves what is said meanwhile a turn of its own, however short", async () => {
    const t = talk();

    await handed(t);
    await over(t, 300);

    expect(t.turns.map((one) => one.over)).toEqual([false, false]);
    expect(t.one.state).toBe("thinking");
  });

  test("is broken into by words said while its answer is being fetched", async () => {
    const t = talk();

    await handed(t);
    t.one.heard([asked, said("14", true, 2_006)]);
    await settle();
    await over(t);
    expect(t.turns[1]!.over).toBe(true);

    await t.send(heard("20"));
    await t.send({ type: "words", text: "Second one." });
    expect(t.speeches[0]!.signal.aborted).toBe(true);
  });

  // Turns "10" and "20" handed on, each sounding nothing.
  async function handedTwice(t: ReturnType<typeof talk>) {
    await t.one.start();

    for (const id of ["10", "20"]) {
      t.spoke();
      await settle();
      await t.send(heard(id));
      await t.send(ended(null, true));
      await t.send(null);
    }
  }

  // The answer of the newest fetch read to its end.
  async function read(t: ReturnType<typeof talk>) {
    const { feed } = t.speeches.at(-1)!;

    await t.send(sound(0), feed);
    await t.send(ended(null), feed);
    await t.send(null, feed);
    await t.drained();
  }

  test("settles every turn handed on before the one answer read", async () => {
    const t = talk();
    const room = [asked, said("20", false, 2_010), said("30", true, 2_020)];

    await handedTwice(t);
    t.one.heard(room);
    await settle();
    await read(t);
    t.one.heard([...room, said("31", true, 2_030)]);
    await settle();

    // Nothing is awaited any more, so the next message is read as one no turn handed on.
    expect(t.speeches.map((one) => one.messageId)).toEqual(["30", "31"]);
  });

  test("still waits for a turn handed on after the answer read was written", async () => {
    const t = talk();
    const room = [asked, said("14", true, 2_005), said("20", false, 2_010)];

    await handedTwice(t);
    t.one.heard(room);
    await settle();
    await read(t);
    t.one.heard([...room, said("30", true, 2_020)]);
    await settle();

    expect(t.speeches.map((one) => one.messageId)).toEqual(["14", "30"]);
  });

  test("is stopped by speaking over it, with nothing to cut", async () => {
    const t = talk();

    await handed(t);
    t.one.heard([asked, said("14", true, 2_006)]);
    await settle();
    await t.send({ type: "sentence", index: 0, text: "Found it." }, t.speeches[0]!.feed);
    await t.send(sound(0), t.speeches[0]!.feed);
    await over(t);
    await t.send(heard("20"));
    await t.send({ type: "words", text: "Second one." });

    expect(t.speeches[0]!.signal.aborted).toBe(true);
    expect(t.cuts).toEqual([]);
    expect(t.one.state).toBe("thinking");
  });

  test("by a failed turn is not the sentence that turn said, and is read once", async () => {
    const t = talk();

    await sounding(t);
    await t.send(failed(true, "11"));
    await t.send(null);
    await t.drained();

    t.one.heard([asked, said("11", true, 2_001)]);
    await settle();
    expect(t.speeches).toHaveLength(0);

    t.one.heard([asked, said("11", true, 2_001), said("14", true, 2_009)]);
    await settle();
    expect(t.speeches.map((one) => one.messageId)).toEqual(["14"]);
  });

  test("broken into as it said so is still waited for", async () => {
    const t = talk();

    await sounding(t);
    await t.send({ type: "handed", request: "look it up" });
    t.started();
    await settle();
    t.one.heard([asked, said("14", true, 2_006)]);
    await settle();

    expect(t.speeches).toHaveLength(0);
    t.spoke();
    await settle();
    await t.send(heard("20"));
    await t.send({ type: "words", text: "Sure." });
    await t.send(ended("21"));
    await t.send(null);
    expect(t.speeches.map((one) => one.messageId)).toEqual(["14"]);
  });
});

test("a talk that cannot open the microphone says so and stays off", async () => {
  const failures: TalkFailure[] = [];
  const one = new LiveTalk({
    open: () => Promise.reject(new Error("denied")),
    road: {} as TalkRoad,
    now: () => 0,
    changed: () => {},
    timed: () => {},
    caption: () => {},
    failed: (what) => failures.push(what)
  });

  await one.start();

  expect(failures).toEqual(["open"]);
  expect(one.state).toBe("off");
});

test("lines of a talk are read whole however they are split", async () => {
  const text = `${JSON.stringify(heard("10"))}\n${JSON.stringify(ended("11"))}\n`;
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.length; at += 7) controller.enqueue(bytes.slice(at, at + 7));

      controller.close();
    }
  });
  const read: LiveTalkLine[] = [];

  for await (const line of linesOf(body)) read.push(line);

  expect(read).toEqual([heard("10"), ended("11")]);
});

test("the player plays pieces one after another and answers the sentences that had begun", async () => {
  const stopped: number[] = [];
  let now = 0;
  let made = 0;
  const clock: string[] = [];
  const player = talkPlayer({
    now: () => now,
    latency: () => 0,
    suspend: () => clock.push("suspend"),
    resume: () => clock.push("resume"),
    piece: (samples) => {
      const number = made++;

      return { duration: samples.length / 24_000, start: () => {}, stop: () => stopped.push(number) };
    }
  });
  const second = () => new Uint8Array(48_000);

  expect(player.play(0, "One.", second())).toBe(0);
  expect(player.play(1, "Two.", second())).toBe(1_000);
  expect(player.play(2, "Three.", second())).toBe(2_000);
  now = 1.5;
  player.hush();

  expect(player.stop()).toEqual(["One.", "Two."]);
  // Stopping leaves no held clock behind for the next answer.
  expect(clock).toEqual(["suspend", "resume"]);
  expect(stopped).toEqual([0, 1, 2]);
  await player.drained();
});

test("the microphone is asked for echo cancellation, without noise suppression or gain control", () => {
  expect(microphoneAsked(null).audio).toMatchObject({ echoCancellation: true, noiseSuppression: false, autoGainControl: false });
  expect(microphoneAsked(null).audio).not.toHaveProperty("deviceId");
});

test("a chosen microphone is asked for without requiring it", () => {
  expect(microphoneAsked("mic-a").audio).toMatchObject({ echoCancellation: true, deviceId: { ideal: "mic-a" } });
});

test("a turn carries the settings its microphone was opened with", async () => {
  const sent: FormData[] = [];
  const globals: Record<string, unknown> = globalThis;

  globals.$fetch = async (_path: string, options: { body: FormData }) => {
    sent.push(options.body);

    return new ReadableStream<Uint8Array>();
  };

  const track = { label: "m".repeat(200), getSettings: () => ({ echoCancellation: true, sampleRate: 48_000, deviceId: "mic-a" }) };
  const microphone = microphoneSettings(track);

  await talkRoad(1, () => microphone).turn(new Blob(), 1000, false, new AbortController().signal);

  expect(JSON.parse(String(sent[0]!.get("microphone")))).toEqual({ label: "m".repeat(120), echoCancellation: true, sampleRate: 48_000 });
});

test("a microphone's report goes to its room, and failing to send it raises nothing", async () => {
  const sent: [string, unknown][] = [];
  const globals: Record<string, unknown> = globalThis;

  globals.$fetch = async (path: string, options: { body: unknown }) => {
    sent.push([path, options.body]);

    throw new Error("offline");
  };

  const said = { stage: "closed", speaker: true, seconds: 3, error: null, frames: 9, peak: 0.1, speech: 0.9, voices: 1, silence: null, context: "running", sounding: "running" } as const;

  talkRoad(7).report(said);
  await new Promise((done) => setImmediate(done));

  expect(sent).toEqual([["/api/rooms/7/live-microphone", said]]);
});
