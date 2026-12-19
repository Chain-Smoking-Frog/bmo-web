import { LIVE_SILENCE_MS } from "./live-talk";

import type { EarHandlers, TalkPlayer, TalkRoad, TurnEars } from "./live-talk";
import type { LiveTalkLine } from "#shared/live-talk";
import type { ExactMessageId } from "#shared/types";

// The browser's side of a live talk (docs/web.md, 「Live talk」): the microphone with its voice detector, the player
// of the answer's sound, and the requests to the console's server.

// The voice engine's samples: mono, sixteen bits.
const SOUND_RATE = 24_000;
// What a frame must score to begin a voice, and what it must score while the agent's own sound plays.
const BEGIN_THRESHOLD = 0.5;
const SPEAKING_THRESHOLD = 0.85;
const END_THRESHOLD = 0.35;

export async function openTalkDevice(handlers: EarHandlers, assets: string): Promise<{ ears: TurnEars; player: TalkPlayer }> {
  // Both are asked for before anything is awaited: a phone allows sound and microphone from a press alone.
  const context = new AudioContext();
  const asked = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  void context.resume();
  let stream: MediaStream | null = null;
  const release = (): void => {
    for (const track of stream?.getTracks() ?? []) track.stop();

    void context.close();
  };

  try {
    stream = await asked;

    const { MicVAD, utils } = await import("@ricky0123/vad-web");
    const given = stream;
    let threshold = BEGIN_THRESHOLD;
    let spokeAt = performance.now();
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
      negativeSpeechThreshold: END_THRESHOLD,
      redemptionMs: LIVE_SILENCE_MS,
      preSpeechPadMs: 300,
      minSpeechMs: 250,
      onFrameProcessed: (probabilities) => {
        if (probabilities.isSpeech >= threshold) spokeAt = performance.now();
      },
      onSpeechRealStart: () => handlers.started(),
      onSpeechEnd: (audio) =>
        handlers.ended(new Blob([utils.encodeWAV(audio, 1, 16_000, 1, 16)], { type: "audio/wav" }), Math.round(performance.now() - spokeAt))
    });

    for (const track of given.getAudioTracks()) track.addEventListener("ended", () => handlers.failed(new Error("the microphone ended")));

    return {
      ears: {
        speaking: (on) => {
          threshold = on ? SPEAKING_THRESHOLD : BEGIN_THRESHOLD;
          vad.setOptions({ positiveSpeechThreshold: threshold });
        },
        close: () => {
          void vad.destroy().finally(release);
        }
      },
      player: talkPlayer(soundOutput(context))
    };
  } catch (error) {
    release();

    throw error;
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
  piece: (samples: Float32Array<ArrayBuffer>) => SoundPiece;
}

export function soundOutput(context: AudioContext): SoundOutput {
  return {
    now: () => context.currentTime,
    latency: () => context.outputLatency ?? 0,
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

/** The answer's pieces played one after another; the context is the ears', which closes it. */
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

export function talkRoad(chatId: number): TalkRoad {
  const ask = (path: string, body: FormData | Record<string, string>, signal: AbortSignal) =>
    $fetch<ReadableStream<Uint8Array>>(`/api/rooms/${chatId}/${path}`, { method: "POST", body, signal, responseType: "stream" });

  return {
    async turn(recording, since, signal) {
      const form = new FormData();

      form.set("file", recording, "turn.wav");
      form.set("since", String(Math.trunc(since)));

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
