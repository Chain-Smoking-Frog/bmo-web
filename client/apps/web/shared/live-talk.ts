import type { ExactMessageId } from "./types";

// What a live talk's routes answer (docs/web.md, 「Live talk」): one JSON object to a line, the answer's words and
// their sound in the order they come.

/** What a turn says of its microphone beside the device's name, read off the settings the browser applied. */
export const MICROPHONE_SETTINGS = ["echoCancellation", "noiseSuppression", "autoGainControl", "sampleRate", "channelCount"] as const;

/** Whether the speaker of a recording is done, and what judging it took in milliseconds. */
export interface LiveTurnEnd {
  ended: boolean;
  ms: number;
}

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
  | { type: "failed"; code: string; handed: boolean; answerId: ExactMessageId | null };
