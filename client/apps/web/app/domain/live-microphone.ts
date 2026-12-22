// A live talk's microphone apart from the browser's objects (docs/web.md, 「Live talk」): the turns devices are
// opened in, the watch on whether sound comes in, and why a talk could not listen.

// Nothing tells when a phone has really let a microphone go, so this is an estimate.
export const RELEASE_PAUSE_MS = 300;
// A sound context that never finishes closing holds the next open no longer than this.
export const CLOSE_MS = 2_000;

export const WATCH_EVERY_MS = 1_000;
export const SILENT_MS = 8_000;
// Two steps of a sixteen-bit sample: at or under this nothing but zeros came in.
const ZERO_PEAK = 2 / 32768;

/** A newer open arrived while this one waited. */
export class SupersededOpen extends Error {}

export interface DeviceTurn {
  // Null where no device is still being let go, so that the open stays inside its press.
  ready: Promise<void> | null;
  superseded: () => boolean;
  // Ends the turn: `closing` is what letting its device go waits on, null where none was made.
  free: (closing: Promise<unknown>[] | null) => void;
}

/** One device at a time: the next opens once the one before is let go. */
export class DeviceTurns {
  private held: Promise<void> | null = null;
  private newest = 0;

  constructor(private readonly wait: (ms: number) => Promise<void>) {}

  take(): DeviceTurn {
    const mine = ++this.newest;
    const before = this.held;
    const over = Promise.withResolvers<void>();
    const superseded = (): boolean => mine !== this.newest;
    let freed = false;

    this.held = over.promise;
    void over.promise.then(() => {
      if (!superseded()) this.held = null;
    });

    return {
      ready:
        before &&
        before.then(() => {
          if (superseded()) throw new SupersededOpen("a newer talk is opening");
        }),
      superseded,
      free: (closing) => {
        if (freed) return;

        freed = true;
        void this.letGo(before, closing).then(over.resolve);
      }
    };
  }

  private async letGo(before: Promise<void> | null, closing: Promise<unknown>[] | null): Promise<void> {
    await before;

    if (closing === null) return;

    await Promise.race([Promise.allSettled(closing), this.wait(CLOSE_MS)]);
    await this.wait(RELEASE_PAUSE_MS);
  }
}

export type Silence = "zeros" | "no-frames" | "muted";

/** What has come in from an open microphone, and whether it has stopped giving sound. */
export class MicrophoneWatch {
  frames = 0;
  peak = 0;
  speech = 0;
  voices = 0;
  muted = false;
  private at = 0;
  private seen = 0;
  private openMs = 0;
  private unframedMs = 0;
  private mutedMs = 0;

  constructor(private readonly now: () => number) {}

  start(): void {
    this.at = this.now();
    this.seen = this.frames;
  }

  frame(speech: number, samples: Float32Array): void {
    this.frames++;
    this.speech = Math.max(this.speech, speech);

    for (const sample of samples) this.peak = Math.max(this.peak, Math.abs(sample));
  }

  voice(): void {
    this.voices++;
  }

  /** Asked every `WATCH_EVERY_MS`; a page that slept counts as two such steps at most. */
  silence(): Silence | null {
    const now = this.now();
    const passed = Math.min(now - this.at, 2 * WATCH_EVERY_MS);

    this.at = now;
    this.openMs += passed;
    this.mutedMs = this.muted ? this.mutedMs + passed : 0;
    this.unframedMs = this.frames === this.seen ? this.unframedMs + passed : 0;
    this.seen = this.frames;

    if (this.mutedMs >= SILENT_MS) return "muted";
    if (this.unframedMs >= SILENT_MS) return "no-frames";

    // A quiet room after any sound is no fault.
    return this.openMs >= SILENT_MS && this.peak <= ZERO_PEAK ? "zeros" : null;
  }
}

/** The answer's sound could not be opened, or broke. */
export class SoundShut extends Error {
  override name = "SoundShutError";
}

/** The microphone is open and gives no sound. */
export class SilentMicrophone extends Error {
  override name = "SilentMicrophoneError";
}

export type MicrophoneFault = "denied" | "absent" | "busy" | "shut" | "silent" | "failed";

const FAULTS = new Map<unknown, MicrophoneFault>([
  ["NotAllowedError", "denied"],
  ["NotFoundError", "absent"],
  ["NotReadableError", "busy"],
  ["AbortError", "busy"],
  ["SoundShutError", "shut"],
  ["SilentMicrophoneError", "silent"]
]);

export function faultOf(error: unknown): MicrophoneFault {
  return FAULTS.get((error as { name?: unknown } | null)?.name) ?? "failed";
}
