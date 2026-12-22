import { TAP_FFT } from "bmo-ui/app/domain/sound-tap";

import { keptAudioChoice, playOn, thresholdsOf } from "./audio-devices";
import { DeviceTurns, MicrophoneWatch, SilentMicrophone, SoundShut, SupersededOpen, WATCH_EVERY_MS } from "./live-microphone";
import { LIVE_ASK_MS } from "./live-talk";
import { TurnEnds } from "./live-turn-end";
import { MICROPHONE_SETTINGS } from "#shared/live-talk";

import type { Silence } from "./live-microphone";
import type { EarHandlers, TalkPlayer, TalkRoad, TurnEars } from "./live-talk";
import type { TurnWaits } from "./live-turn-end";
import type { LiveMicrophone, LiveTalkLine, LiveTurnEnd } from "#shared/live-talk";
import type { ExactMessageId } from "#shared/types";

// The browser's side of a live talk (docs/web.md, 「Live talk」): the microphone with its voice detector, the player
// of the answer's sound, and the requests to the console's server.

// The voice engine's samples: mono, sixteen bits.
const SOUND_RATE = 24_000;
// A device's name is cut here, so that a turn's microphone field stays within what the console's server reads.
const LABEL_CHARS = 120;
// A sound context not running this long after the microphone was granted is not going to.
const RUNNING_MS = 2_000;
// How long after opening the microphone is reported, by when sound has come in if it is going to.
const REPORT_AFTER_MS = 5_000;

// Shared by every room's screen, since leaving one for another hands the microphone over too.
const turns = new DeviceTurns((ms) => new Promise((done) => setTimeout(done, ms)));

/** What the microphone is asked for. */
export function microphoneAsked(input: string | null, echo = true): MediaStreamConstraints {
  const audio: MediaTrackConstraints = { channelCount: 1, echoCancellation: echo, noiseSuppression: false, autoGainControl: false };

  // "ideal": a chosen microphone that is gone leaves the default one rather than failing.
  if (input !== null) audio.deviceId = { ideal: input };

  return { audio };
}

function appliedMicrophone(track: Pick<MediaStreamTrack, "label" | "getSettings">) {
  const applied = track.getSettings();

  return { label: track.label.slice(0, LABEL_CHARS), ...Object.fromEntries(MICROPHONE_SETTINGS.map((name) => [name, applied[name]])) };
}

/** The microphone as the browser opened it, as one line of JSON. */
export function microphoneSettings(track: Pick<MediaStreamTrack, "label" | "getSettings">): string {
  return JSON.stringify(appliedMicrophone(track));
}

/** Whether the speaker of a recording is done. */
export type TurnEndJudge = (sound: Blob, signal: AbortSignal) => Promise<boolean>;

/** What a screen reads the talk's sound off: the microphone's, and the answer's on its way out. */
export interface TalkTaps {
  mic: AnalyserNode;
  heard: AnalyserNode;
}

function analyserOf(context: AudioContext): AnalyserNode {
  const analyser = context.createAnalyser();

  analyser.fftSize = TAP_FFT;

  return analyser;
}

export async function openTalkDevice(handlers: EarHandlers, assets: string, judge: TurnEndJudge, report: (said: LiveMicrophone) => void, waits?: TurnWaits): Promise<{ ears: TurnEars; player: TalkPlayer; taps: TalkTaps; microphone: string }> {
  const turn = turns.take();
  const contexts: AudioContext[] = [];
  const watching = new AbortController();
  let stream: MediaStream | null = null;
  let watched: ReturnType<typeof setInterval> | undefined;
  let reporting: ReturnType<typeof setTimeout> | undefined;
  const watch = new MicrophoneWatch(() => performance.now());
  let speaker = false;
  let askedAt = performance.now();
  let fault: unknown = null;
  let silence: Silence | null = null;
  const tell = (stage: LiveMicrophone["stage"]): void => {
    const track = stream?.getAudioTracks()[0];

    report({
      stage,
      speaker,
      seconds: Math.round((performance.now() - askedAt) / 100) / 10,
      error: fault === null ? null : String(fault),
      ...(track && appliedMicrophone(track)),
      frames: watch.frames,
      peak: watch.peak,
      speech: watch.speech,
      voices: watch.voices,
      silence,
      context: contexts[0]?.state ?? null,
      sounding: contexts[1]?.state ?? null
    });
  };
  const fail = (error: unknown): void => {
    fault = error;
    handlers.failed(error);
  };
  const release = (): void => {
    watching.abort();
    clearInterval(watched);
    clearTimeout(reporting);

    for (const track of stream?.getTracks() ?? []) track.stop();

    turn.free(contexts.length === 0 ? null : contexts.splice(0).map((one) => one.close()));
  };
  const contextOf = (): AudioContext => {
    const made = new AudioContext();

    contexts.push(made);

    return made;
  };

  try {
    // Only where a device is still being let go: one opened beside it keeps the phone's mode of the one before.
    if (turn.ready !== null) await turn.ready;

    const chosen = keptAudioChoice();
    const thresholds = thresholdsOf(chosen.sensitivity, chosen.speaker);
    speaker = chosen.speaker;
    askedAt = performance.now();
    // All are asked for before anything else is awaited: a phone allows sound and microphone from a press.
    const context = contextOf();
    // The answer sounds in a context of its own, so that holding it leaves the microphone's running.
    const sounding = contextOf();
    const asked = navigator.mediaDevices.getUserMedia(microphoneAsked(chosen.input, !chosen.speaker));
    wake(context);
    wake(sounding);
    stream = await asked;

    if (turn.superseded()) throw new SupersededOpen("a newer talk is opening");

    wake(context);
    wake(sounding);
    await playOn(sounding, chosen.output);
    await Promise.all([running(context, new SilentMicrophone("the microphone's context did not run")), running(sounding, new SoundShut("the sound's context did not run"))]);

    const { MicVAD, utils } = await import("@ricky0123/vad-web");
    const given = stream;
    const wav = (sound: Float32Array): Blob => new Blob([utils.encodeWAV(sound, 1, 16_000, 1, 16)], { type: "audio/wav" });
    const ends = new TurnEnds({
      waits,
      judge: (sound, signal) => judge(wav(sound), signal),
      send: (sound, spoken) => handlers.ended(wav(sound), spoken),
      now: () => performance.now(),
      after: (ms, run) => {
        const timer = setTimeout(run, ms);

        return () => clearTimeout(timer);
      }
    });
    let threshold = thresholds.begin;
    let beganAt = performance.now();
    let spokeAt = beganAt;
    const vad = await MicVAD.new({
      model: "v5",
      baseAssetPath: assets,
      onnxWASMBasePath: assets,
      // One thread: more asks for a cross-origin isolated page.
      ortConfig: (ort) => {
        ort.env.wasm.numThreads = 1;
        ort.env.logLevel = "error";
      },
      audioContext: context,
      getStream: async () => given,
      pauseStream: async () => {},
      resumeStream: async () => given,
      positiveSpeechThreshold: threshold,
      negativeSpeechThreshold: thresholds.end,
      redemptionMs: LIVE_ASK_MS,
      preSpeechPadMs: 300,
      minSpeechMs: 250,
      onFrameProcessed: (probabilities, frame) => {
        watch.frame(probabilities.isSpeech, frame);

        if (probabilities.isSpeech >= thresholds.begin) spokeAt = performance.now();
      },
      onSpeechStart: () => {
        beganAt = performance.now();
        watch.voice();
        ends.spoke();
      },
      onSpeechRealStart: () => handlers.started(),
      onVADMisfire: () => {
        if (!ends.misfire()) handlers.dropped();
      },
      onSpeechEnd: (audio) => ends.ended(audio, spokeAt, Math.max(0, spokeAt - beganAt))
    });

    const taps: TalkTaps = { mic: analyserOf(context), heard: analyserOf(sounding) };

    context.createMediaStreamSource(given).connect(taps.mic);
    taps.heard.connect(sounding.destination);

    const { signal } = watching;

    for (const track of given.getAudioTracks()) {
      watch.muted = track.muted;
      track.addEventListener("ended", () => fail(new Error("the microphone ended")), { signal });
      track.addEventListener("mute", () => (watch.muted = true), { signal });
      track.addEventListener("unmute", () => (watch.muted = false), { signal });
    }

    context.addEventListener("error", () => fail(new SilentMicrophone("the microphone's context broke")), { signal });
    sounding.addEventListener("error", () => fail(new SoundShut("the sound's context broke")), { signal });
    watch.start();
    watched = setInterval(() => {
      // The sound's context is left as it is: a held answer suspends it on purpose.
      if (context.state !== "running") wake(context);

      silence = watch.silence();

      if (silence === null) return;

      clearInterval(watched);
      fail(new SilentMicrophone(silence));
    }, WATCH_EVERY_MS);
    reporting = setTimeout(() => tell("opened"), REPORT_AFTER_MS);

    return {
      ears: {
        speaking: (on) => {
          threshold = on ? thresholds.speaking : thresholds.begin;
          vad.setOptions({ positiveSpeechThreshold: threshold });
        },
        close: () => {
          ends.close();
          // Told first: letting go closes what it tells of.
          tell("closed");
          // Let go at once, so that the next open finds the microphone free; the detector is taken down after.
          release();
          void vad.destroy().catch(() => {});
        }
      },
      player: talkPlayer(soundOutput(sounding, taps.heard)),
      taps,
      microphone: given.getAudioTracks().map(microphoneSettings)[0] ?? ""
    };
  } catch (error) {
    // An open a newer one replaced is no failure of the microphone.
    if (!(error instanceof SupersededOpen)) {
      fault = error;
      tell("failed");
    }

    release();

    throw error;
  }
}

// A closed context refuses both, which is nothing to tell.
const wake = (context: AudioContext): void => void context.resume().catch(() => {});

async function running(context: AudioContext, shut: Error): Promise<void> {
  if (context.state === "running") return;

  const ran = Promise.withResolvers<void>();
  const look = (): void => {
    if (context.state === "running") ran.resolve();
  };
  const timer = setTimeout(() => ran.reject(shut), RUNNING_MS);

  context.addEventListener("statechange", look);

  try {
    await ran.promise;
  } finally {
    clearTimeout(timer);
    context.removeEventListener("statechange", look);
  }
}

/** One piece of sound as the player handles it. */
export interface SoundPiece {
  duration: number;
  start: (at: number, ended: () => void) => void;
  stop: () => void;
}

/** What the player asks of a sound context. */
export interface SoundOutput {
  now: () => number;
  latency: () => number;
  // Stops the clock and every piece on it, and starts them again from there.
  suspend: () => void;
  resume: () => void;
  piece: (samples: Float32Array<ArrayBuffer>) => SoundPiece;
}

export function soundOutput(context: AudioContext, into: AudioNode = context.destination): SoundOutput {
  return {
    now: () => context.currentTime,
    latency: () => context.outputLatency ?? 0,
    suspend: () => void context.suspend().catch(() => {}),
    resume: () => wake(context),
    piece(samples) {
      const buffer = context.createBuffer(1, samples.length, SOUND_RATE);
      const source = context.createBufferSource();

      buffer.copyToChannel(samples, 0);
      source.buffer = buffer;
      source.connect(into);

      return {
        duration: buffer.duration,
        start(at, ended) {
          source.onended = ended;
          source.start(at);
        },
        stop() {
          source.onended = null;
          source.stop();
        }
      };
    }
  };
}

/** The answer's pieces played one after another; whoever made the context closes it. */
export function talkPlayer(output: SoundOutput): TalkPlayer {
  const playing = new Set<SoundPiece>();
  let sentences: { index: number; text: string; at: number }[] = [];
  let next = 0;
  let waiting: (() => void)[] = [];

  const quiet = (): void => {
    for (const done of waiting) done();

    waiting = [];
  };

  const stop = (): string[] => {
    const heard = sentences.filter((one) => one.at <= output.now()).map((one) => one.text);

    for (const piece of playing) piece.stop();

    playing.clear();
    sentences = [];
    next = 0;
    quiet();
    output.resume();

    return heard;
  };

  return {
    play(sentence, text, sound) {
      const samples = new Int16Array(sound.buffer, sound.byteOffset, sound.byteLength / 2);
      const piece = output.piece(Float32Array.from(samples, (one) => one / 0x8000));
      const at = Math.max(output.now(), next);

      piece.start(at, () => {
        playing.delete(piece);

        if (playing.size === 0) quiet();
      });
      playing.add(piece);
      next = at + piece.duration;

      if (sentences.at(-1)?.index !== sentence) sentences.push({ index: sentence, text, at });

      return (at - output.now() + output.latency()) * 1000;
    },
    async drained() {
      if (playing.size > 0) await new Promise<void>((done) => waiting.push(done));

      if (playing.size === 0) sentences = [];
    },
    hush: () => output.suspend(),
    resume: () => output.resume(),
    stop,
    close: () => void stop()
  };
}

/** A talk's lines as they arrive, one of JSON on each. */
export async function* linesOf(body: ReadableStream<Uint8Array>): AsyncGenerator<LiveTalkLine> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let held = "";

  try {
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      const lines = (held + decoder.decode(next.value, { stream: true })).split("\n");

      held = lines.pop() ?? "";

      for (const line of lines) if (line !== "") yield JSON.parse(line) as LiveTalkLine;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export function talkRoad(chatId: number, microphone: () => string = () => ""): TalkRoad & { turnEnd: TurnEndJudge; report: (said: LiveMicrophone) => void } {
  const ask = (path: string, body: FormData | Record<string, string>, signal: AbortSignal) =>
    $fetch<ReadableStream<Uint8Array>>(`/api/rooms/${chatId}/${path}`, { method: "POST", body, signal, responseType: "stream" });

  return {
    // Kept alive past a page being left, and its failure is nothing to the talk.
    report(said) {
      void $fetch(`/api/rooms/${chatId}/live-microphone`, { method: "POST", body: said, keepalive: true }).catch(() => {});
    },
    async turnEnd(sound, signal) {
      const form = new FormData();

      form.set("file", sound, "turn.wav");

      return (await $fetch<LiveTurnEnd>("/api/live-turn-ends", { method: "POST", body: form, signal })).ended;
    },
    async turn(recording, since, over, signal) {
      const form = new FormData();

      form.set("file", recording, "turn.wav");
      form.set("since", String(Math.trunc(since)));
      if (over) form.set("over", "1");

      const opened = microphone();

      if (opened !== "") form.set("microphone", opened);

      return linesOf(await ask("live-turn", form, signal));
    },
    async speech(messageId, signal) {
      try {
        return linesOf(await ask("live-speech", { messageId }, signal));
      } catch (error) {
        if ((error as { statusCode?: number }).statusCode === 404) return null;

        throw error;
      }
    },
    async cut(messageId, text) {
      return (await $fetch<{ answerId: ExactMessageId | null }>(`/api/rooms/${chatId}/live-cut`, { method: "POST", body: { messageId, text } })).answerId;
    }
  };
}
