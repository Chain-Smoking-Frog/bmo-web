import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";

import { lineFollower, LIVE_CLOSING_MS, LIVE_PART_MS, LiveTalk, serviceFailureText } from "../../../apps/web/app/domain/live-talk";
import { linesOf, microphoneAsked, talkPlayer, talkRoad } from "../../../apps/web/app/domain/live-talk-device";

import type { TalkSocket } from "../../../apps/web/app/domain/live-link";
import type { Captions, EarHandlers, LiveState, LiveTimes, SoundEvents, TalkFailure } from "../../../apps/web/app/domain/live-talk";
import type { LiveSocketEvent, LiveTalkLine } from "../../../apps/web/shared/live-talk";
import type { VoiceBriefing } from "../../../apps/web/shared/types";

// A live talk in the browser (docs/web.md, 「Live talk」): the sound sent as it is said and the agent's lines played as
// they are made, with the microphone, the socket and the speaker standing in.

globalsRestoredAfter(["$fetch"]);

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 50; turn++) await Promise.resolve();
};

const heard = (messageId: string | null, text = "hello"): LiveTalkLine => ({ type: "heard", messageId, text, speaker: null, unknown: null });
const ended = (answerId: string | null, handed = false): LiveTalkLine => ({ type: "ended", answerId, handed });

// 32 ms of sound, as the detector hands it.
const FRAME = 512;

class Socket implements TalkSocket {
  // The words sent, and the samples of sound, in the order they went.
  words: Record<string, unknown>[] = [];
  samples = 0;
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  onclose: ((closed: { code: number }) => void) | null = null;

  send(data: string | ArrayBuffer): void {
    if (typeof data === "string") this.words.push(JSON.parse(data) as Record<string, unknown>);
    else this.samples += data.byteLength / 2;
  }

  close(): void {
    this.closed = true;
  }

  says(event: LiveSocketEvent): void {
    this.onmessage!({ data: JSON.stringify(event) });
  }

  // A part of all that was sent.
  part(messageId: string | null, text = "hello", to = this.samples): void {
    this.says({ type: "part", messageId, text, speaker: null, unknown: null, hearMs: 100, to });
  }

  types(): unknown[] {
    return this.words.map((word) => word.type);
  }
}

const speech = (id: number, messageId: string | null): VoiceBriefing => ({
  id,
  chatId: 1,
  messageId,
  kind: "speech",
  title: null,
  state: "waiting",
  durationMs: null,
  plays: true,
  voiceMessageId: null,
  spoken: true,
  soundAt: 1_000_000,
  finishedAt: null
});

async function talk() {
  let ears!: EarHandlers;
  let clock = 1_000_000;
  const states: LiveState[] = [];
  const times: LiveTimes[] = [];
  const captions: Captions[] = [];
  const failures: TalkFailure[] = [];
  const sockets: Socket[] = [];
  const timers: { ms: number; run: () => void; off: boolean }[] = [];
  const played: string[] = [];
  const speaker: string[] = [];
  let events: SoundEvents | null = null;
  const one = new LiveTalk({
    async open(handlers) {
      ears = handlers;

      return {
        ears: { speaking: () => {}, close: () => {} },
        speaker: {
          play: (url, next) => {
            played.push(url);
            events = next;
          },
          hush: () => speaker.push("hush"),
          resume: () => speaker.push("resume"),
          stop: () => speaker.push("stop"),
          heardSeconds: () => 1.25,
          close: () => {}
        }
      };
    },
    socket: () => {
      const socket = new Socket();

      sockets.push(socket);

      return socket;
    },
    soundUrl: (id) => `/sound/${id}`,
    waits: () => ({ silenceMs: 300, patienceMs: 1_200 }),
    now: () => clock,
    after: (ms, run) => {
      const timer = { ms, run, off: false };

      timers.push(timer);

      return () => void (timer.off = true);
    },
    changed: (state) => states.push(state),
    timed: (next) => times.push(next),
    caption: (next) => captions.push(next),
    failed: (what) => failures.push(what)
  });

  await one.start();
  sockets[0]!.onopen!();

  const frames = (ms: number, voice: boolean): void => {
    for (let at = 0; at < ms; at += 32) {
      clock += 32;
      ears.frame(new Int16Array(FRAME), voice, voice);
    }
  };

  return {
    one,
    states,
    times,
    captions,
    failures,
    sockets,
    timers,
    played,
    speaker,
    frames,
    socket: () => sockets.at(-1)!,
    // Speech long enough to be surely speech.
    speaks(ms = 640): void {
      frames(ms, true);
      ears.started();
    },
    sounds: () => events!.sounding(),
    ends: () => events!.ended(),
    fire: (ms: number) => timers.filter((timer) => timer.ms === ms && !timer.off).forEach((timer) => (timer.off = true, timer.run())),
    tick: (ms: number) => (clock += ms),
    person: () => captions.at(-1)!.person
  };
}

describe("what is said", () => {
  test("goes as it is said, from a moment before it began until its part, each pause and return told", async () => {
    const t = await talk();

    t.frames(1_000, false);
    expect(t.socket().samples).toBe(0);

    t.speaks();
    expect(t.socket().types()).toEqual(["resume"]);
    expect(t.socket().samples).toBeGreaterThanOrEqual((640 + 300) * 16);

    t.frames(400, false);
    t.speaks(320);
    t.frames(400, false);
    expect(t.socket().types()).toEqual(["resume", "pause", "resume", "pause"]);

    t.socket().part("10");
    const sent = t.socket().samples;

    t.frames(1_000, false);
    expect(t.socket().samples).toBe(sent);
  });

  test("shows as it is heard, and words that left nothing give the line back", async () => {
    const t = await talk();

    t.speaks();
    t.socket().says({ type: "partial", text: "hel" });
    expect(t.person()).toBe("hel");
    t.frames(400, false);
    t.socket().part("10", "hello");
    expect(t.person()).toBe("hello");

    t.speaks();
    t.socket().says({ type: "partial", text: "um" });
    t.frames(400, false);
    t.socket().part(null, "um");
    expect(t.person()).toBe("hello");
  });

  test("goes on being sent where an earlier part is answered after later words", async () => {
    const t = await talk();

    t.speaks();
    t.frames(400, false);
    const first = t.socket().samples;

    t.speaks();
    t.frames(400, false);
    t.socket().part("10", "first", first);
    const sent = t.socket().samples;

    t.frames(320, false);
    expect(t.socket().samples).toBeGreaterThan(sent);
  });

  test("not yet answered is sent again first on a socket that broke, and a refused one ends the talk", async () => {
    const t = await talk();

    t.speaks();
    t.frames(400, false);
    const sent = t.socket().samples;

    t.socket().onclose!({ code: 1006 });
    t.fire(1_000);
    t.socket().onopen!();

    expect(t.sockets).toHaveLength(2);
    expect(t.socket().samples).toBe(sent);
    expect(t.socket().types()).toEqual(["pause"]);

    t.socket().onclose!({ code: 1008 });
    expect(t.failures).toEqual(["turn"]);
    expect(t.one.state).toBe("off");
  });

  test("is given up after sockets that broke as soon as they stood", async () => {
    const t = await talk();

    for (let at = 1; at <= 5; at++) {
      t.socket().onopen!();
      t.socket().says({ type: "ready" });
      t.socket().onclose!({ code: 1011 });
      t.fire(1_000 * at);
    }

    expect(t.sockets).toHaveLength(5);
    expect(t.failures).toEqual(["turn"]);
    expect(t.one.state).toBe("off");
  });

  test("as the talk is turned off still reaches its part before the socket closes", async () => {
    const t = await talk();

    t.speaks();
    t.one.stop();
    expect(t.one.state).toBe("off");
    expect(t.socket().types()).toEqual(["resume", "pause"]);
    expect(t.socket().closed).toBe(false);

    t.socket().part("10");
    expect(t.socket().closed).toBe(true);
    expect(t.timers.some((timer) => timer.ms === LIVE_CLOSING_MS && !timer.off)).toBe(false);
  });
});

describe("what the agent speaks", () => {
  test("is played in the order it is told, each once, and nothing else of the room is read", async () => {
    const t = await talk();

    t.one.heard([{ messageId: "20", text: "[Voice] the first" }, { messageId: "21", text: "written only" }]);
    t.one.speech("sounding", speech(1, "20"));
    t.one.speech("sounding", speech(2, null));
    t.one.speech("ended", { ...speech(1, "20"), state: "done" });
    t.sounds();

    expect([t.one.state, t.captions.at(-1)!.agent]).toEqual(["speaking", "the first"]);
    expect(t.played).toEqual(["/sound/1"]);

    t.ends();
    t.sounds();
    t.ends();
    expect(t.played).toEqual(["/sound/1", "/sound/2"]);
    expect(t.one.state).toBe("listening");
  });

  test("stops as the speaker begins, goes on where it was no speech, and is told of as cut", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.speaks();

    expect(t.speaker).toEqual(["hush"]);
    expect(t.one.state).toBe("listening");
    expect(t.socket().words.slice(1)).toEqual([{ type: "over" }, { type: "cut", messageId: "20", seconds: 1.3 }]);

    // No part comes of it.
    t.frames(2_200, false);
    t.fire(LIVE_PART_MS);
    expect(t.speaker).toEqual(["hush", "resume"]);
    expect(t.socket().types().at(-1)).toBe("uncut");
  });

  test("is let go where words were said over it, and what came meanwhile is played in the quiet", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.speaks();
    t.one.speech("sounding", speech(2, "21"));
    expect(t.played).toEqual(["/sound/1"]);

    t.frames(400, false);
    t.socket().part("30", "wait");

    expect(t.speaker).toEqual(["hush", "stop"]);
    expect(t.played).toEqual(["/sound/1", "/sound/2"]);
  });

  test("times the first line after a part, from the end of what was said", async () => {
    const t = await talk();

    t.speaks();
    t.frames(320, false);
    t.tick(180);
    t.socket().part("10");
    t.tick(2_000);
    t.one.speech("sounding", speech(1, null));
    t.tick(300);
    t.sounds();

    expect(t.times).toEqual([{ silenceMs: 400, judgeMs: null, hearMs: 100, sentenceMs: 2_000, voiceMs: 300, playMs: 0, totalMs: 2_800, messageId: "10" }]);
    expect(t.socket().words.at(-1)).toMatchObject({ type: "timed", totalMs: 2_800 });
  });
});

test("a talk that cannot open the microphone says so and stays off", async () => {
  const failures: TalkFailure[] = [];
  const one = new LiveTalk({
    open: () => Promise.reject(new Error("denied")),
    socket: () => new Socket(),
    soundUrl: () => "",
    waits: () => undefined,
    now: () => 0,
    after: () => () => {},
    changed: () => {},
    timed: () => {},
    caption: () => {},
    failed: (what) => failures.push(what)
  });

  await one.start();

  expect(failures).toEqual(["open"]);
  expect(one.state).toBe("off");
});

describe("a chosen speech service's failure", () => {
  test("names the side that failed, and leaves any other code to the talk's own sentence", () => {
    const said = (key: string, params?: Record<string, unknown>): string => (params === undefined ? key : `${key}:${String(params.side)}`);

    expect(serviceFailureText(said, "turn", "service-key-refused")).toBe("room.error.live_service.key_refused:room.error.live_service.hearing");
    expect(serviceFailureText(said, "voice", "service-gone")).toBe("room.error.live_service.gone:room.error.live_service.voice");
    expect(serviceFailureText(said, "voice", "bad-request")).toBeNull();
    expect(serviceFailureText(said, "turn", undefined)).toBeNull();
  });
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

test("the player plays pieces one after another and is drained once the last has ended", async () => {
  const starts: number[] = [];
  const ends: (() => void)[] = [];
  const player = talkPlayer({
    now: () => 0,
    piece: (samples) => ({ duration: samples.length / 24_000, start: (at, ended) => (starts.push(at), ends.push(ended)), stop: () => {} })
  });
  let drained = false;

  player.play(new Uint8Array(48_000));
  player.play(new Uint8Array(48_000));
  const waited = player.drained().then(() => (drained = true));

  ends[0]!();
  await settle();
  expect(drained).toBe(false);
  ends[1]!();
  await waited;
  expect(starts).toEqual([0, 1]);
});

test("the microphone is asked for echo cancellation, without noise suppression or gain control", () => {
  expect(microphoneAsked(null).audio).toMatchObject({ echoCancellation: true, noiseSuppression: false, autoGainControl: false });
  expect(microphoneAsked(null).audio).not.toHaveProperty("deviceId");
});

test("a chosen microphone is asked for without requiring it", () => {
  expect(microphoneAsked("mic-a").audio).toMatchObject({ echoCancellation: true, deviceId: { ideal: "mic-a" } });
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

describe("following another device's line", () => {
  test("plays a line once, holds and carries it on, and lets go of the followed line alone", () => {
    const did: string[] = [];
    let ended = (): void => {};
    const follow = lineFollower(
      {
        play: (url, events) => {
          did.push(`play ${url}`);
          ended = events.ended;
        },
        hush: () => void did.push("hush"),
        resume: () => void did.push("resume"),
        stop: () => void did.push("stop")
      },
      (id) => `/sound/${id}`
    );

    follow(7, "playing");
    follow(7, "paused");
    follow(7, "playing");
    follow(8, "paused");
    follow(8, "ended");
    follow(7, "ended");
    follow(8, "playing");
    ended();
    follow(8, "playing");

    expect(did).toEqual(["play /sound/7", "hush", "resume", "stop", "play /sound/8", "stop", "play /sound/8"]);
  });
});
