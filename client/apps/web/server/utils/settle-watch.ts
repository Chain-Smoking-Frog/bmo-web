// A pass repeated for a while after a kick (docs/accounts.md, 「A node added by an install code」 and 「Desktop
// pairing」): the machines an account added are settled as their hub agents attach, each pass answering how many
// still wait, and the watch ending once none does or its span runs out.

/**
 * How a watch's passes are repeated: every `everyMs` while something waits, for at most `forMs` after the last kick,
 * the time read off `now` and each interval waited out by `wait`. A test shortens them.
 */
export interface WatchTimes {
  everyMs: number;
  forMs: number;
  now: () => number;
  wait: (ms: number) => Promise<void>;
}

/** The times a watch starts with: a pass every five seconds, for twenty minutes after the last kick. */
export function watchTimes(): WatchTimes {
  return {
    everyMs: 5_000,
    forMs: 20 * 60_000,
    now: (): number => Date.now(),
    wait: async (ms: number): Promise<void> => await new Promise((resolve) => setTimeout(resolve, ms))
  };
}

/** A watch: kicked to start or lengthen it, and its running round, settled once it ends, or none. */
export interface SettleWatch {
  kick: () => void;
  round: () => Promise<void> | null;
}

/** A watch over `pass`, one at a time, its failures written to the log under `what`. */
export function settleWatch(what: string, times: WatchTimes, pass: () => Promise<number>): SettleWatch {
  let watching: Promise<void> | null = null;
  let until = 0;

  const watch = async (): Promise<void> => {
    while (times.now() < until) {
      try {
        if ((await pass()) === 0) return;
      } catch (error) {
        console.warn(`${what}: a pass could not be made: ${String(error)}`);
      }
      await times.wait(times.everyMs);
    }
  };

  return {
    kick: (): void => {
      until = times.now() + times.forMs;

      if (watching !== null) return;

      watching = watch().finally(() => {
        watching = null;
      });
    },
    round: (): Promise<void> | null => watching
  };
}
