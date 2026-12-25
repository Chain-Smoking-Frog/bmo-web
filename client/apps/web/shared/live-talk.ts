import type { ExactMessageId } from "./types";

// What a live talk's routes answer (docs/web.md, 「Live talk」): one JSON object to a line, the answer's words and
// their sound in the order they come.

/** What a turn says of its microphone beside the device's name, read off the settings the browser applied. */
export const MICROPHONE_SETTINGS = ["echoCancellation", "noiseSuppression", "autoGainControl", "sampleRate", "channelCount"] as const;

/** How a talk's microphone was opened and whether sound came in from it, as the console's server logs it. */
export interface LiveMicrophone {
  stage: "opened" | "closed" | "failed";
  speaker: boolean;
  // Since the microphone was asked for.
  seconds: number;
  error: string | null;
  label?: string;
  echoCancellation?: boolean | string;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
  sampleRate?: number;
  channelCount?: number;
  frames: number;
  // The loudest sample, 0 to 1, and the highest probability of speech.
  peak: number;
  speech: number;
  voices: number;
  silence: string | null;
  // The states of the microphone's sound context and of the answer's.
  context: string | null;
  sounding: string | null;
}

export const LIVE_MICROPHONE_FIELDS: readonly (keyof LiveMicrophone)[] = [
  ...["stage", "speaker", "seconds", "error", "label"] as const,
  ...MICROPHONE_SETTINGS,
  ...["frames", "peak", "speech", "voices", "silence", "context", "sounding"] as const
];

/** What a turn took on its way to the first sound, in milliseconds. */
export interface LiveTiming {
  // The speech server's hearing, as the receiver measured it.
  hearMs: number | null;
  // From the request to the words heard, then from there to the answer's first words and first whole sentence.
  heardMs: number | null;
  wordsMs: number | null;
  sentenceMs: number | null;
  // From that sentence to its first sound, and from the request to it.
  voiceMs: number;
  serverMs: number;
  // The voice engine's own stages, from its `Speech-Timing` header.
  speech: unknown;
}

export type LiveTalkLine =
  // What was said, and the number its message stands under; null where nothing was heard. `speaker` is the shown name
  // of the account whose voice it sounded like and `unknown` the number of a voice nobody registered, each null where
  // the receiver showed none.
  | { type: "heard"; messageId: ExactMessageId | null; text: string; speaker: string | null; unknown: number | null }
  | { type: "words"; text: string }
  // The turn went on to the supervisor's own round.
  | { type: "handed"; request: string }
  // A sentence about to sound; the sound lines of its number follow it.
  | { type: "sentence"; index: number; text: string }
  // 24 kHz mono 16-bit little-endian samples, base64.
  | { type: "sound"; index: number; data: string }
  | ({ type: "timing" } & LiveTiming)
  // The last line of an answer: `handed` where the supervisor's own answer is still to come.
  | { type: "ended"; answerId: ExactMessageId | null; handed: boolean }
  // `reason` is why it was not heard or said: the voice engine's code, or `unreachable` where no engine answered.
  | { type: "failed"; code: string; handed: boolean; answerId: ExactMessageId | null; reason?: string };

/** What the browser says on a talk's socket beside its sound, one JSON object to a text frame; its sound goes as
 * binary frames of 16 kHz mono 16-bit little-endian samples (docs/web.md, 「The live talk's socket」). */
export type LiveSocketWord =
  // Speech began over the agent's voice, and how far into which of its messages.
  | { type: "over" }
  | { type: "cut"; messageId: ExactMessageId; seconds: number }
  // What the last `over` and `cut` were said of was no speech.
  | { type: "uncut" }
  // A line began to sound `agoMs` ago, its first sound having been held `playMs` before it played.
  | { type: "sounded"; messageId: ExactMessageId; agoMs: number; playMs: number };

/** A voice of the talk as far as it is told apart. `number` stays while the talk does, `speaker` is the name it is
 * known by and `unknown` the number of a voice nobody registered; `settled` once nothing more is to be told of it. */
export interface LiveVoice {
  number: number;
  speaker: string | null;
  unknown: number | null;
  settled: boolean;
}

/** A part as it was kept: null `messageId` where it left nothing, `voice` null where nobody was told apart. */
export interface LiveHeard {
  messageId: ExactMessageId | null;
  voice: LiveVoice | null;
  // The lines of the agent's this part took back before they sounded.
  withdrawn: ExactMessageId[];
}

/** The stages of an answer's way from the end of what was said to its first sound, in the order they pass. */
export const LIVE_STAGES = ["quietMs", "hearingMs", "keptMs", "enteredMs", "recallMs", "thinkingMs", "speakMs", "voiceMs", "playMs"] as const;

export type LiveStage = (typeof LIVE_STAGES)[number];

/** One answer's time by stage in milliseconds, as the receiver measured it; a stage it does not know is left out. */
export type LiveStages = Partial<Record<LiveStage, number>> & { totalMs: number };

/** What the console's server says on a talk's socket, one JSON object to a text frame. */
export type LiveSocketEvent =
  | { type: "ready" }
  // Whether a part is being said; false only after every part it opened was told.
  | { type: "speaking"; on: boolean }
  // The words so far of the part being said.
  | { type: "partial"; text: string; voice: LiveVoice | null }
  // A part the speaker finished; `to` is the sample, of all this socket was sent, the next part begins with.
  | ({ type: "part"; text: string; to: number } & LiveHeard)
  // The stages of the answer a line told as sounded gave.
  | { type: "stages"; messageId: ExactMessageId; stages: LiveStages }
  // No part still to be told holds any sound before the sample `to`.
  | { type: "quiet"; to: number }
  // `to` as a part's, where a part was not kept.
  | { type: "failed"; code: string; reason?: string; to?: number };

/** How a line of a live talk stands on the device that sounds it. */
export const LIVE_VOICE_PHASES = ["playing", "paused", "ended"] as const;

export type LiveVoicePhase = (typeof LIVE_VOICE_PHASES)[number];
