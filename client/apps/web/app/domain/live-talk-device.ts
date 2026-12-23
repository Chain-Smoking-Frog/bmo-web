import { TAP_FFT } from "bmo-ui/app/domain/sound-tap";

import { keptAudioChoice, playOn, thresholdsOf } from "./audio-devices";
import { DeviceTurns, MicrophoneWatch, SilentMicrophone, SoundShut, SupersededOpen, WATCH_EVERY_MS } from "./live-microphone";
import { LIVE_WAITS } from "./live-sound";
import { MICROPHONE_SETTINGS } from "#shared/live-talk";

import type { Silence } from "./live-microphone";
import type { TalkWaits } from "./live-sound";
import type { EarHandlers, SoundEvents, TalkEars, TalkPlayer, TalkRoad, TalkSpeaker } from "./live-talk";
import type { LiveMicrophone, LiveTalkLine } from "#shared/live-talk";

// The browser's side of a live talk (docs/web.md, 「Live talk」): the microphone with its voice detector, the player
// of what the agent speaks, and the requests to the console's server.

// Played in the press, so that a phone lets the element play what comes later.
const SILENT_WAV = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";
// The voice engine's samples: mono, sixteen bits.
const SOUND_RATE = 24_000;
// A device's name is cut here, so that a report stays within what the console's server reads.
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

/** What a screen reads the talk's sound off: the microphone's, the answer's on its way out, and the answer's as
 * another device sounds it. */
export interface TalkTaps {
  mic: AnalyserNode;
  heard: AnalyserNode;
  elsewhere: AnalyserNode;
}

function analyserOf(context: AudioContext): AnalyserNode {
  const analyser = context.createAnalyser();

  analyser.fftSize = TAP_FFT;

  return analyser;
}

export async function openTalkDevice(handlers: EarHandlers, assets: string, report: (said: LiveMicrophone) => void, waits: TalkWaits = LIVE_WAITS): Promise<{ ears: TalkEars; speaker: TalkSpeaker; taps: TalkTaps; follower: TalkSpeaker }> {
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
  let element: HTMLAudioElement | null = null;
  let copy: HTMLAudioElement | null = null;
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

    element?.pause();
    copy?.pause();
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
    // What is spoken sounds in a context of its own, on the output the reader chose.
    const sounding = contextOf();

    element = new Audio(SILENT_WAV);
    void element.play().catch(() => {});
    // Sounds nothing here: a line another device sounds is played on it for the spectrum alone.
    copy = new Audio(SILENT_WAV);
    void copy.play().catch(() => {});

    const asked = navigator.mediaDevices.getUserMedia(microphoneAsked(chosen.input, !chosen.speaker));
    wake(context);
    wake(sounding);
    stream = await asked;

    if (turn.superseded()) throw new SupersededOpen("a newer talk is opening");

    wake(context);
    wake(sounding);
    await playOn(sounding, chosen.output);
    await Promise.all([running(context, new SilentMicrophone("the microphone's context did not run")), running(sounding, new SoundShut("the sound's context did not run"))]);

    const { MicVAD } = await import("@ricky0123/vad-web");
    const given = stream;
    let threshold = thresholds.begin;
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
      redemptionMs: waits.silenceMs,
      preSpeechPadMs: 0,
      minSpeechMs: 250,
      onFrameProcessed: (probabilities, frame) => {
        watch.frame(probabilities.isSpeech, frame);
        handlers.frame(samplesOf(frame), probabilities.isSpeech >= threshold, probabilities.isSpeech >= thresholds.end);
      },
      onSpeechStart: () => watch.voice(),
      onSpeechRealStart: () => handlers.started()
    });

    const taps: TalkTaps = { mic: analyserOf(context), heard: analyserOf(sounding), elsewhere: analyserOf(sounding) };
    const unheard = sounding.createGain();

    context.createMediaStreamSource(given).connect(taps.mic);
    taps.heard.connect(sounding.destination);
    sounding.createMediaElementSource(element).connect(taps.heard);
    unheard.gain.value = 0;
    unheard.connect(sounding.destination);
    taps.elsewhere.connect(unheard);
    sounding.createMediaElementSource(copy).connect(taps.elsewhere);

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
          // Told first: letting go closes what it tells of.
          tell("closed");
          // Let go at once, so that the next open finds the microphone free; the detector is taken down after.
          release();
          void vad.destroy().catch(() => {});
        }
      },
      speaker: talkSpeaker(element),
      follower: talkSpeaker(copy),
      taps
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

const samplesOf = (frame: Float32Array): Int16Array => Int16Array.from(frame, (one) => Math.max(-0x8000, Math.min(0x7fff, Math.round(one * 0x8000))));

/** One element playing one line after another, each from the first of its sound the server has. */
export function talkSpeaker(element: HTMLAudioElement): TalkSpeaker {
  let events: SoundEvents | null = null;
  const letGo = (): void => {
    events = null;
    element.onplaying = element.onended = element.onerror = null;
    element.pause();
  };
  const go = (): void =>
    void element.play().catch((error: unknown) => {
      // A pause that overtook the start is no fault of the sound's.
      if ((error as Error).name !== "AbortError") events?.failed(error);
    });

  return {
    play(url, next) {
      letGo();
      events = next;
      element.onplaying = () => next.sounding();
      element.onended = () => next.ended();
      element.onerror = () => next.failed(new Error("the spoken line cannot be played"));
      element.src = url;
      go();
    },
    hush: () => element.pause(),
    resume: () => {
      if (events !== null) go();
    },
    stop: letGo,
    heardSeconds: () => element.currentTime,
    close: letGo
  };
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
  piece: (samples: Float32Array<ArrayBuffer>) => SoundPiece;
}

export function soundOutput(context: AudioContext): SoundOutput {
  return {
    now: () => context.currentTime,
    piece(samples) {
      const buffer = context.createBuffer(1, samples.length, SOUND_RATE);
      const source = context.createBufferSource();

      buffer.copyToChannel(samples, 0);
      source.buffer = buffer;
      source.connect(context.destination);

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

/** A line's pieces played one after another; whoever made the context closes it. */
export function talkPlayer(output: SoundOutput): TalkPlayer {
  const playing = new Set<SoundPiece>();
  let next = 0;
  let waiting: (() => void)[] = [];

  const quiet = (): void => {
    for (const done of waiting) done();

    waiting = [];
  };

  return {
    play(sound) {
      const samples = new Int16Array(sound.buffer, sound.byteOffset, sound.byteLength / 2);
      const piece = output.piece(Float32Array.from(samples, (one) => one / 0x8000));
      const at = Math.max(output.now(), next);

      piece.start(at, () => {
        playing.delete(piece);

        if (playing.size === 0) quiet();
      });
      playing.add(piece);
      next = at + piece.duration;
    },
    async drained() {
      if (playing.size > 0) await new Promise<void>((done) => waiting.push(done));
    },
    close() {
      for (const piece of playing) piece.stop();

      playing.clear();
      quiet();
    }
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

export function talkRoad(chatId: number): TalkRoad & { report: (said: LiveMicrophone) => void } {
  return {
    // Kept alive past a page being left, and its failure is nothing to the talk.
    report(said) {
      void $fetch(`/api/rooms/${chatId}/live-microphone`, { method: "POST", body: said, keepalive: true }).catch(() => {});
    },
    async speech(messageId, signal) {
      try {
        return linesOf(await $fetch<ReadableStream<Uint8Array>>(`/api/rooms/${chatId}/live-speech`, { method: "POST", body: { messageId }, signal, responseType: "stream" }));
      } catch (error) {
        if ((error as { statusCode?: number }).statusCode === 404) return null;

        throw error;
      }
    }
  };
}
