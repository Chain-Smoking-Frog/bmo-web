import { LIVE_ASK_MS, LIVE_JUDGE_SAMPLES, LIVE_PATIENCE_MS, LIVE_SILENCE_MS } from "./live-talk";

import type { SpokenTurn } from "./live-talk";
import type { RoomSessionActs } from "#shared/types";

// When a turn of a live talk is over (docs/web.md, 「Live talk」): what was said up to each pause is held and judged,
// and goes once the judge finds it finished, or once the pause has stood long enough.

/** How long a pause stands behind what the judge finds finished, and behind what it finds unfinished. */
export type TurnWaits = NonNullable<RoomSessionActs["liveWaits"]>;

const DEFAULT_WAITS: TurnWaits = { silenceMs: LIVE_ASK_MS, patienceMs: LIVE_PATIENCE_MS };

export interface TurnEndDeps {
  // Whether the speaker of the sound is done; it may fail, or answer too late.
  judge: (sound: Float32Array, signal: AbortSignal) => Promise<boolean>;
  send: (sound: Float32Array, spoken: SpokenTurn) => void;
  now: () => number;
  // Runs once after a while; answers how to call that off.
  after: (ms: number, run: () => void) => () => void;
  // The supervisor's own waits; the defaults where it holds none.
  waits?: TurnWaits;
}

export class TurnEnds {
  private held: Float32Array[] = [];
  private speechMs = 0;
  private lastSpeechAt = 0;
  // Whether the judge found what is held finished; null with no judgement.
  private finished: boolean | null = null;
  private judgeMs: number | null = null;
  private asking: AbortController | null = null;
  private calledOff: (() => void) | null = null;

  private readonly waits: TurnWaits;

  constructor(private readonly deps: TurnEndDeps) {
    this.waits = deps.waits ?? DEFAULT_WAITS;
  }

  get holding(): boolean {
    return this.held.length > 0;
  }

  /** A pause has begun after a piece of speech: `speechMs` long, its last sound at `lastSpeechAt`. */
  ended(segment: Float32Array, lastSpeechAt: number, speechMs: number): void {
    this.halt();
    this.held.push(segment);
    this.speechMs += speechMs;
    this.lastSpeechAt = lastSpeechAt;
    this.finished = null;
    this.judgeMs = null;
    this.waitUntil(this.silence());
    void this.ask();
  }

  /** The speech goes on: nothing goes, and what is held stays. */
  spoke(): void {
    this.halt();
  }

  /** What sounded like speech was none: the pause goes on by its own clock. False where nothing is held. */
  misfire(): boolean {
    if (!this.holding) return false;

    this.waitUntil(this.silence());

    return true;
  }

  close(): void {
    this.halt();
    this.held = [];
    this.speechMs = 0;
  }

  private async ask(): Promise<void> {
    const asking = new AbortController();
    const askedAt = this.deps.now();
    let done: boolean;

    this.asking = asking;

    try {
      done = await this.deps.judge(joined(this.held).slice(-LIVE_JUDGE_SAMPLES), asking.signal);
    } catch {
      // The wait set as the pause began stands.
      return;
    }

    if (this.asking !== asking) return;

    this.asking = null;
    this.judgeMs = Math.round(this.deps.now() - askedAt);

    this.finished = done;

    // The judge is asked only once the shortest wait has stood.
    if (done && this.waits.silenceMs <= LIVE_ASK_MS) this.flush();
    else if (done && this.deps.now() - this.lastSpeechAt >= this.waits.silenceMs) this.flush();
    else this.waitUntil(this.silence());
  }

  // The pause what is held waits out, by what the judge has said of it.
  private silence(): number {
    if (this.finished === null) return Math.max(LIVE_SILENCE_MS, this.waits.silenceMs);

    return this.finished ? this.waits.silenceMs : this.waits.patienceMs;
  }

  // Sends once the pause has stood `silence` long, at once where it already has.
  private waitUntil(silence: number): void {
    this.calledOff?.();
    this.calledOff = this.deps.after(Math.max(0, this.lastSpeechAt + silence - this.deps.now()), () => this.flush());
  }

  private flush(): void {
    const sound = joined(this.held);
    const spoken = { silentMs: Math.round(this.deps.now() - this.lastSpeechAt), speechMs: Math.round(this.speechMs), judgeMs: this.judgeMs };

    this.close();
    this.deps.send(sound, spoken);
  }

  private halt(): void {
    this.calledOff?.();
    this.calledOff = null;
    this.asking?.abort();
    this.asking = null;
  }
}

function joined(pieces: Float32Array[]): Float32Array {
  const whole = new Float32Array(pieces.reduce((sum, one) => sum + one.length, 0));
  let at = 0;

  for (const piece of pieces) {
    whole.set(piece, at);
    at += piece.length;
  }

  return whole;
}
