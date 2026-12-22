import type { RoomSessionActs } from "#shared/types";

// Which of the microphone's sound a live talk sends (docs/web.md, 「Live talk」): from a moment before speech begins
// until the part it made is answered, or the speaker has been quiet past the patience. All times are counted in the
// samples themselves, which is what the hearing side cuts by.

/** The pause after which the hearing side is told of it, and how long it may stand before a part is cut anyway. */
export type TalkWaits = NonNullable<RoomSessionActs["liveWaits"]>;

export const LIVE_WAITS: TalkWaits = { silenceMs: 300, patienceMs: 1_200 };

export const PER_MS = 16;
const BEFORE_SPEECH = 300 * PER_MS;
// Sent past the patience, so that the hearing side surely reaches it.
const PAST_PATIENCE_MS = 500;

export interface GateOut {
  sound: (samples: Int16Array) => void;
  pause: () => void;
  resume: () => void;
  // Sound stopped going, the speaker quiet past the patience.
  stopped: () => void;
}

export class SoundGate {
  private before: Int16Array[] = [];
  private sending = false;
  private paused = false;
  private silent = 0;

  constructor(private readonly out: GateOut, private readonly waits: TalkWaits = LIVE_WAITS) {}

  get open(): boolean {
    return this.sending;
  }

  /** The speaker is speaking, or has not yet paused. */
  get voiced(): boolean {
    return this.sending && !this.paused;
  }

  /** How long the sound sent has been quiet at its end. */
  get quietSamples(): number {
    return this.silent;
  }

  // `begins` where the frame starts speech, `holds` where it carries speech already begun on.
  frame(samples: Int16Array, begins: boolean, holds: boolean): void {
    if (!this.sending) {
      this.before.push(samples);

      while (this.before.reduce((sum, one) => sum + one.length, 0) - this.before[0]!.length >= BEFORE_SPEECH + samples.length) this.before.shift();

      if (!begins) return;

      this.sending = true;
      this.paused = false;
      this.silent = 0;
      this.out.resume();
      for (const one of this.before.splice(0)) this.out.sound(one);

      return;
    }

    if (this.paused && begins) {
      this.paused = false;
      this.silent = 0;
      this.out.resume();
    }

    this.out.sound(samples);

    if (!this.paused && holds) {
      this.silent = 0;

      return;
    }

    this.silent += samples.length;

    if (!this.paused && this.silent >= this.waits.silenceMs * PER_MS) {
      this.paused = true;
      this.out.pause();
    } else if (this.paused && this.silent >= (this.waits.patienceMs + PAST_PATIENCE_MS) * PER_MS) {
      this.sending = false;
      this.out.stopped();
    }
  }

  /** A part was answered: with the speaker paused, there is nothing more to send. */
  taken(): void {
    if (this.paused) this.sending = false;
  }

  /** The microphone closes: the quiet that ends what was being said is made up, so that its part is still cut. */
  flush(): void {
    if (!this.sending) return;

    if (!this.paused) this.out.pause();

    this.sending = false;
    this.out.sound(new Int16Array((this.waits.patienceMs + PAST_PATIENCE_MS) * PER_MS));
  }
}
