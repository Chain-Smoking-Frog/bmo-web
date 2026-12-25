import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";

import { lineFollower, LIVE_CLOSING_MS, LIVE_PART_MS, LiveTalk, serviceFailureText, voiceFailureText } from "../../../apps/web/app/domain/live-talk";
import { linesOf, microphoneAsked, talkPlayer, talkRoad } from "../../../apps/web/app/domain/live-talk-device";

import type { TalkSocket } from "../../../apps/web/app/domain/live-link";
import type { Captions, EarHandlers, LiveState, LiveTimes, SoundEvents, TalkFailure, TalkVoices } from "../../../apps/web/app/domain/live-talk";
import type { LiveSocketEvent, LiveTalkLine, LiveVoice } from "../../../apps/web/shared/live-talk";
import type { VoiceBriefing } from "../../../apps/web/shared/types";

// A live talk in the browser (docs/web.md, 「Live talk」): all the microphone's sound sent as it comes and the agent's lines played as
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
  // The words sent, the samples of sound, and how many of those are not blank.
  words: Record<string, unknown>[] = [];
  samples = 0;
  real = 0;
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  onclose: ((closed: { code: number }) => void) | null = null;

  send(data: string | ArrayBuffer): void {
    if (typeof data === "string") this.words.push(JSON.parse(data) as Record<string, unknown>);
    else {
      this.samples += data.byteLength / 2;
      this.real += new Int16Array(data).filter((one) => one !== 0).length;
    }
  }

  close(): void {
    this.closed = true;
  }

  says(event: LiveSocketEvent): void {
    this.onmessage!({ data: JSON.stringify(event) });
  }

  speaking(on: boolean): void {
    this.says({ type: "speaking", on });
  }

  // A part of all that was sent.
  part(messageId: string | null, text = "hello", voice: LiveVoice | null = null, withdrawn: string[] = []): void {
    this.says({ type: "part", messageId, text, voice, withdrawn, to: this.samples });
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
  const voices: TalkVoices[] = [];
  const failures: TalkFailure[] = [];
  const reasons: (string | undefined)[] = [];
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
    voiced: (next) => voices.push(next),
    failed: (what, _, reason) => {
      failures.push(what);
      reasons.push(reason);
    }
  });

  await one.start();
  sockets[0]!.onopen!();

  // The samples the microphone handed over.
  let mic = 0;
  const frames = (ms: number, voice: boolean): void => {
    for (let at = 0; at < ms; at += 32) {
      clock += 32;
      mic += FRAME;
      ears.frame(new Int16Array(FRAME).fill(1), voice);
    }
  };

  return {
    one,
    states,
    times,
    captions,
    voices,
    mic: () => mic,
    failures,
    reasons,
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
    breaks: () => events!.failed(new Error("broke off")),
    ends: () => events!.ended(),
    fire: (ms: number) => timers.filter((timer) => timer.ms === ms && !timer.off).forEach((timer) => (timer.off = true, timer.run())),
    tick: (ms: number) => (clock += ms),
    person: () => captions.at(-1)!.person
  };
}

describe("what is said", () => {
  test("all goes as it comes, silence included", async () => {
    const t = await talk();

    t.frames(1_000, false);
    t.speaks();
    t.frames(1_000, false);

    expect([t.socket().samples, t.socket().real]).toEqual([t.mic(), t.mic()]);
    expect(t.socket().words).toEqual([]);
  });

  test("shows as it is heard, and words that left nothing give the line back", async () => {
    const t = await talk();

    t.speaks();
    t.frames(400, false);
    t.socket().speaking(true);
    t.socket().says({ type: "partial", text: "hel", voice: null });
    expect(t.person()).toBe("hel");
    expect(t.captions.at(-1)!.messageId).toBeUndefined();
    t.socket().part("10", "hello");
    t.socket().speaking(false);
    expect([t.person(), t.captions.at(-1)!.messageId]).toEqual(["hello", "10"]);

    t.socket().speaking(true);
    t.socket().says({ type: "partial", text: "um", voice: null });
    t.socket().speaking(false);
    expect(t.person()).toBe("hello");
  });

  test("names each voice by its number, for its earlier lines too, and starts over where a number is given again", async () => {
    const t = await talk();
    const voice = (speaker: string | null, settled: boolean): LiveVoice => ({ number: 1, speaker, unknown: null, settled });

    t.socket().part("10", "first", voice(null, false));
    t.socket().says({ type: "partial", text: "next", voice: voice("tester", true) });
    t.socket().part("11", "next", voice(null, true));

    expect(t.captions.at(-1)!.voice).toBe(1);
    expect([...t.voices.at(-1)!.lines]).toEqual([["10", 1], ["11", 1]]);
    expect(t.voices.at(-1)!.voices.get(1)).toEqual(voice("tester", true));

    t.socket().part("12", "another", voice(null, false));

    expect([...t.voices.at(-1)!.lines]).toEqual([["12", 1]]);
    expect(t.voices.at(-1)!.voices.get(1)).toEqual(voice(null, false));
  });

  test("keeps a voice's lines where a guess about it ran ahead of the part before", async () => {
    const t = await talk();

    t.socket().part("10", "first", { number: 1, speaker: null, unknown: null, settled: false });
    t.socket().says({ type: "partial", text: "next", voice: { number: 1, speaker: "tester", unknown: null, settled: true } });
    t.socket().part("11", "next", { number: 1, speaker: null, unknown: null, settled: false });

    expect([...t.voices.at(-1)!.lines]).toEqual([["10", 1], ["11", 1]]);
    expect(t.voices.at(-1)!.voices.get(1)!.speaker).toBe("tester");
  });

  test("and a part may still be cut from is sent again first on a socket that broke, and a refused one ends the talk", async () => {
    const t = await talk();

    t.frames(320, false);
    t.socket().says({ type: "quiet", to: t.socket().samples });
    const letGo = t.mic();

    t.frames(640, true);
    t.socket().onclose!({ code: 1006 });
    t.fire(1_000);
    t.socket().onopen!();

    expect(t.sockets).toHaveLength(2);
    expect(t.socket().samples).toBe(t.mic() - letGo);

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
    t.frames(400, false);
    t.socket().speaking(true);
    t.one.stop();
    expect(t.one.state).toBe("off");
    // The pause that ends it is made up in blank sound, past the patience.
    expect([t.socket().samples - t.mic(), t.socket().real]).toEqual([2_200 * 16, t.mic()]);
    expect(t.socket().closed).toBe(false);

    t.socket().part("10");
    t.socket().speaking(false);
    expect(t.socket().closed).toBe(true);
    expect(t.timers.some((timer) => timer.ms === LIVE_CLOSING_MS && !timer.off)).toBe(false);
  });

  test("just begun as the talk is turned off is waited for until the engine heard it out", async () => {
    const t = await talk();

    t.speaks();
    t.one.stop();
    t.socket().speaking(false);
    expect(t.socket().closed).toBe(false);
    t.socket().speaking(true);
    t.socket().speaking(false);
    expect(t.socket().closed).toBe(true);
  });

  test("is not waited for by a talk turned off in silence", async () => {
    const t = await talk();

    t.frames(2_000, false);
    t.one.stop();
    expect([t.socket().closed, t.socket().samples]).toEqual([true, t.mic()]);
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

  test("is heard by the engine as blank sound of the same length while no voice speaks over it", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.frames(2_016, false);
    t.ends();
    expect([t.socket().samples, t.socket().real]).toEqual([t.mic(), 0]);

    t.frames(320, false);
    expect(t.socket().real).toBe(10 * FRAME);
  });

  test("stops as a voice speaks over it, what was held back going as it was heard, and is told of as cut", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.speaks();

    expect(t.speaker).toEqual(["hush"]);
    expect(t.one.state).toBe("listening");
    expect(t.socket().words.slice(1)).toEqual([{ type: "over" }, { type: "cut", messageId: "20", seconds: 1.3 }]);
    expect(t.socket().samples).toBe(t.mic());
    expect(t.socket().real).toBeGreaterThanOrEqual(300 * 16);
  });

  test("goes on where the engine heard no voice in time", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.speaks();
    t.fire(LIVE_PART_MS);

    expect(t.speaker).toEqual(["hush", "resume"]);
    expect(t.socket().types().at(-1)).toBe("uncut");
  });

  test("waits out what the engine hears, and goes on where that left nothing", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.speaks();
    t.frames(400, false);
    t.socket().speaking(true);
    t.fire(LIVE_PART_MS);
    expect(t.speaker).toEqual(["hush"]);

    t.socket().part(null);
    t.socket().speaking(false);
    expect(t.speaker).toEqual(["hush", "resume"]);
    expect(t.socket().types().at(-1)).toBe("uncut");
  });

  test("goes on where the socket that heard the voice broke and the next hears none", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.speaks();
    t.socket().speaking(true);
    t.socket().onclose!({ code: 1006 });
    t.fire(LIVE_PART_MS);

    expect(t.speaker).toEqual(["hush", "resume"]);
  });

  test("is let go where words were said over it, and what came meanwhile is played in the quiet", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.speaks();
    t.frames(400, false);
    t.socket().speaking(true);
    t.one.speech("sounding", speech(2, "21"));
    t.socket().part("30", "wait");
    expect(t.speaker).toEqual(["hush", "stop"]);
    expect(t.played).toEqual(["/sound/1"]);

    t.socket().speaking(false);
    expect(t.played).toEqual(["/sound/1", "/sound/2"]);
    expect(t.socket().types()).not.toContain("uncut");
  });

  test("waits for words the browser heard begin before the engine told the ones before them over", async () => {
    const t = await talk();

    t.speaks();
    t.socket().speaking(true);
    t.speaks();
    t.socket().speaking(false);
    t.socket().speaking(true);
    t.one.speech("sounding", speech(1, "20"));
    const real = t.socket().real;

    t.frames(320, true);
    expect(t.played).toEqual([]);
    expect(t.socket().real - real).toBe(10 * FRAME);

    t.frames(400, false);
    t.socket().speaking(false);
    expect(t.played).toEqual(["/sound/1"]);
  });

  test("waits for a part the engine hears though the browser heard none begin", async () => {
    const t = await talk();

    t.socket().speaking(true);
    t.one.speech("sounding", speech(1, "20"));
    expect(t.played).toEqual([]);

    t.socket().speaking(false);
    expect(t.played).toEqual(["/sound/1"]);
  });

  test("is told as it first sounds, its name awaited, and its stages stand under the words it answered", async () => {
    const t = await talk();

    t.socket().part("10");
    t.one.speech("sounding", speech(1, null));
    t.tick(300);
    t.sounds();
    expect(t.socket().words).toEqual([]);

    t.tick(50);
    t.one.speech("changed", speech(1, "20"));
    t.sounds();

    expect(t.socket().words).toEqual([{ type: "sounded", messageId: "20", agoMs: 50, playMs: 300 }]);

    t.socket().says({ type: "stages", messageId: "20", stages: { recallMs: 200, totalMs: 900 } });
    expect(t.times).toEqual([{ recallMs: 200, totalMs: 900, messageId: "10" }]);
  });

  test("never sounds once a part took it back, though the screen has yet to hear of it", async () => {
    const t = await talk();

    t.speaks();
    t.socket().speaking(true);
    t.one.speech("sounding", speech(1, "20"));
    t.one.speech("sounding", speech(2, "21"));
    t.socket().part("30", "no wait", null, ["20"]);
    t.frames(400, false);
    t.socket().speaking(false);

    expect(t.played).toEqual(["/sound/2"]);
  });

  test("is let go as its message is deleted, and unheard as the engine stops it", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.one.speech("sounding", speech(2, "21"));
    t.one.speech("sounding", speech(3, "22"));
    t.one.stopped([1, 2]);
    expect(t.speaker).toEqual([]);

    t.one.heard([{ messageId: "20", text: "gone", deletedAt: 1 }]);
    expect(t.speaker).toEqual(["stop"]);
    expect(t.played).toEqual(["/sound/1", "/sound/3"]);
  });
});

describe("words that were not said aloud", () => {
  test("are told once with their reason, and a line of that message not heard yet is never played", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.one.speech("sounding", speech(2, "20"));
    t.one.speech("sounding", speech(3, "21"));
    t.one.unsaid("20", "speaking-failed");

    expect(t.reasons).toEqual(["speaking-failed"]);
    expect(t.speaker).toEqual(["stop"]);
    expect(t.played).toEqual(["/sound/1", "/sound/3"]);
  });

  test("leave a line already sounding, whose breaking off is not told of again", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.sounds();
    t.one.unsaid("20", "speech-slow");

    expect([t.one.state, t.speaker]).toEqual(["speaking", []]);
    t.breaks();
    expect(t.reasons).toEqual(["speech-slow"]);
  });

  test("with no message only tell, and a talk that is off says nothing", async () => {
    const t = await talk();

    t.one.speech("sounding", speech(1, "20"));
    t.one.unsaid(null, "bad-request");
    expect([t.reasons, t.speaker]).toEqual([["bad-request"], []]);

    t.one.stop();
    t.one.unsaid(null, "bad-request");
    expect(t.reasons).toEqual(["bad-request"]);
  });

  test("are said by the engine's reason, a chosen service's first, else only as not heard", () => {
    const said = (key: string): string => key;
    const of = (reason?: string) => voiceFailureText(said, reason).replace("room.error.", "");

    expect(["bad-request", "unconverted-run", "unknown-emotion"].map(of)).toEqual(Array(3).fill("live_voice.unreadable"));
    expect(["not-found", "retired-voice"].map(of)).toEqual(Array(2).fill("live_voice.unusable"));
    expect(of("unreachable")).toBe("live_voice.unreachable");
    expect(["failed", "speaking-failed", "speech-slow"].map(of)).toEqual(Array(3).fill("live_voice.unmade"));
    expect(of("service-gone")).toBe("live_service.gone");
    expect([of("toString"), of(undefined)]).toEqual(["live_voice_failed", "live_voice_failed"]);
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
