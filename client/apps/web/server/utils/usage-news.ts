import type { StreamEvent } from "./unit-stream";

/** The console's word that a reading of remaining usage was stored. It carries nothing, since whose reading it was is
 * no other reader's to know: each tab reads its own reader's figures again (`docs/web.md`, 「Usage in the title bar」). */
export const USAGE_WORD = "usage";

/** The agency's event that a reading was stored or an account's spend was written. */
export const USAGE_KIND = "usage.changed";

/** The span the word is said once in, so a busy deployment has every tab read no more often than this. */
export const USAGE_SAID_EVERY_MS = 3_000;

export function tellsUsage(events: readonly StreamEvent[]): boolean {
  return events.some((event) => event.name === USAGE_KIND);
}

export interface Spaced {
  /** Says at once where nothing was said within the span, and otherwise once as the span ends. */
  say: () => void;
  /** Drops what is still waiting to be said, and says nothing from then on. */
  stop: () => void;
}

export function spaced(said: () => void, everyMs: number, later: (run: () => void, ms: number) => () => void = afterTimeout): Spaced {
  let letGo: (() => void) | null = null;
  let waiting = false;
  let stopped = false;

  function speak(): void {
    waiting = false;
    letGo = later(() => {
      letGo = null;

      if (waiting) speak();
    }, everyMs);
    said();
  }

  return {
    say: () => {
      if (stopped) return;

      if (letGo === null) speak();
      else waiting = true;
    },
    stop: () => {
      stopped = true;
      letGo?.();
    }
  };
}

function afterTimeout(run: () => void, ms: number): () => void {
  const timer = setTimeout(run, ms);

  return () => clearTimeout(timer);
}
