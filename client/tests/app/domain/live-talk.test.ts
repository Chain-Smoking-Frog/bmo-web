import { describe, expect, test } from "bun:test";

import { LiveTalk, SINCE_MARGIN_MS } from "../../../apps/web/app/domain/live-talk";
import { linesOf, talkPlayer } from "../../../apps/web/app/domain/live-talk-device";

import type { EarHandlers, LiveState, LiveTimes, TalkFailure, TalkRoad } from "../../../apps/web/app/domain/live-talk";
import type { LiveTalkLine } from "../../../apps/web/shared/live-talk";

// A live talk's states, its barge-in and its times (docs/web.md, 「Live talk」), with the ears, the road and the player
// standing in.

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
const heard = (messageId: string | null): LiveTalkLine => ({ type: "heard", messageId, text: "hello" });
const ended = (answerId: string | null, handed = false): LiveTalkLine => ({ type: "ended", answerId, handed });
const failed = (handed: boolean, answerId: string | null = null): LiveTalkLine => ({ type: "failed", code: "slow", handed, answerId });
const timing: LiveTalkLine = { type: "timing", hearMs: 100, heardMs: 120, wordsMs: 200, sentenceMs: 300, voiceMs: 400, serverMs: 900, speech: null };

function talk() {
  let ears!: EarHandlers;
  let clock = 1_000_000;
  const states: LiveState[] = [];
  const times: LiveTimes[] = [];
  const failures: TalkFailure[] = [];
  const thresholds: boolean[] = [];
  const cuts: [string, string][] = [];
  const turns: { since: number; signal: AbortSignal; feed: ReturnType<typeof channel> }[] = [];
  const speeches: { messageId: string; signal: AbortSignal; feed: ReturnType<typeof channel> }[] = [];
  const others = new Set<string>();
  const played: string[] = [];
  const closed: string[] = [];
  let drain: (() => void) | null = null;
  let playing = false;

  const road: TalkRoad = {
    async turn(_recording, since, signal) {
      const feed = channel();

      turns.push({ since, signal, feed });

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
          stop: () => {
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
    failed: (what) => failures.push(what)
  });

  return {
    one,
    states,
    times,
    failures,
    thresholds,
    cuts,
    turns,
    speeches,
    others,
    closed,
    started: () => ears.started(),
    spoke: (silentMs = 600) => ears.ended(new Blob(), silentMs),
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
    t.spoke(610);
    await settle();
    t.pass(150);
    await t.send(heard("10"));
    t.pass(800);
    await t.send(timing);
    await t.send({ type: "sentence", index: 0, text: "First one." });
    await t.send(sound(0));

    const [times] = t.times;

    expect(times).toEqual({ silenceMs: 610, hearMs: 150, sentenceMs: 300, voiceMs: 400, playMs: 150, totalMs: 1610, messageId: "10" });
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
    expect(t.one.state).toBe("thinking");
  });
});

describe("speaking over the agent", () => {
  test("stops the sound and the request, keeps what was heard, and sends the next turn after it", async () => {
    const t = talk();

    await sounding(t);
    t.started();
    await settle();

    expect(t.turns[0]!.signal.aborted).toBe(true);
    expect(t.cuts).toEqual([["10", "First one."]]);
    expect(t.one.state).toBe("listening");

    t.spoke();
    await settle();
    expect(t.turns).toHaveLength(2);
    expect(t.one.state).toBe("thinking");
  });

  test("before the words are kept lets them be kept, then removes their answer before the next turn goes", async () => {
    const t = talk();

    await t.one.start();
    t.spoke();
    await settle();
    t.started();
    t.spoke();
    await settle();

    expect(t.turns).toHaveLength(1);
    expect(t.turns[0]!.signal.aborted).toBe(false);

    await t.send(heard("10"), t.turns[0]!.feed);

    expect(t.turns[0]!.signal.aborted).toBe(true);
    expect(t.cuts).toEqual([["10", ""]]);
    expect(t.turns).toHaveLength(2);
  });

  test("while thinking cuts nothing where no words were kept", async () => {
    const t = talk();

    await t.one.start();
    t.spoke();
    await settle();
    t.started();
    await t.send(heard(null));

    expect(t.cuts).toEqual([]);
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

  test("is thought about until the answer comes, which is then read aloud once", async () => {
    const t = talk();

    await handed(t);
    expect(t.one.state).toBe("thinking");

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
    await t.send(ended(null), feed);
    await t.send(null, feed);
    await t.drained();
    expect(t.one.state).toBe("listening");

    t.one.heard([asked, said("14", true, 2_006), said("15", true, 2_007)]);
    await settle();
    expect(t.speeches).toHaveLength(1);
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

  test("is stopped by speaking over it, with nothing to cut", async () => {
    const t = talk();

    await handed(t);
    t.one.heard([asked, said("14", true, 2_006)]);
    await settle();
    await t.send({ type: "sentence", index: 0, text: "Found it." }, t.speeches[0]!.feed);
    await t.send(sound(0), t.speeches[0]!.feed);
    t.started();
    await settle();

    expect(t.speeches[0]!.signal.aborted).toBe(true);
    expect(t.cuts).toEqual([]);
    expect(t.one.state).toBe("listening");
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
  const sources: { at: number; stopped: boolean; onended: (() => void) | null }[] = [];
  const context = {
    currentTime: 0,
    destination: {},
    createBuffer: (_channels: number, length: number, rate: number) => ({ duration: length / rate, copyToChannel: () => {} }),
    createBufferSource: () => {
      const source = {
        at: 0,
        stopped: false,
        onended: null as (() => void) | null,
        buffer: null,
        connect: () => {},
        start(at: number) {
          source.at = at;
        },
        stop() {
          source.stopped = true;
        }
      };

      sources.push(source);

      return source;
    }
  };
  const player = talkPlayer(context as unknown as BaseAudioContext);
  const second = () => new Uint8Array(48_000);

  expect(player.play(0, "One.", second())).toBe(0);
  expect(player.play(1, "Two.", second())).toBe(1_000);
  expect(player.play(2, "Three.", second())).toBe(2_000);
  context.currentTime = 1.5;

  expect(player.stop()).toEqual(["One.", "Two."]);
  expect(sources.every((one) => one.stopped)).toBe(true);
  await player.drained();
});
