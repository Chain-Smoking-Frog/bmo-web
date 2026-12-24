import type { BriefingDesk, BriefingSound, DeskDeps, HeardBriefing, SoundHandlers } from "./briefing";

// One voice at a time in one browser, however many tabs it stands open in (docs/web.md, 「Messages」, the briefing's
// player). Each heard sound of a tab's desk takes the browser's one turn, a Web Lock, before it starts, and a tab
// closing hands the briefings nobody has heard yet to those left. A browser without Web Locks is given the desk alone.

/** What a desk shares with the browser's other tabs. */
export interface SharedBrowser {
  locks: Pick<LockManager, "request">;
  relay: (receive: (said: unknown) => void) => { post: (left: HeardBriefing[]) => void; close: () => void };
  /** Calls back as the page goes for good; returns what stops it. */
  leaving: (gone: () => void) => () => void;
}

const TURN = "bmo-one-voice";

function sharedBrowser(): SharedBrowser | null {
  if (!("locks" in navigator) || typeof BroadcastChannel === "undefined") return null;

  return {
    locks: navigator.locks,
    relay: (receive) => {
      const channel = new BroadcastChannel(TURN);

      channel.onmessage = (message: MessageEvent<unknown>) => receive(message.data);

      return { post: (left) => channel.postMessage(left), close: () => channel.close() };
    },
    leaving: (gone) => {
      const hidden = (event: PageTransitionEvent): void => {
        if (!event.persisted) gone();
      };

      window.addEventListener("pagehide", hidden);

      return () => window.removeEventListener("pagehide", hidden);
    }
  };
}

export interface OneVoice {
  desk: BriefingDesk;
  close: () => void;
}

export function oneVoice(make: (deps: DeskDeps) => BriefingDesk, deps: DeskDeps, browser: SharedBrowser | null = sharedBrowser()): OneVoice {
  if (browser === null) {
    const alone = make(deps);

    return { desk: alone, close: () => alone.close() };
  }

  const turn = turnOf(browser.locks, deps.pagePlaying, () => desk.resume());
  const desk = make({ ...deps, sound: (src, on) => turn.sound((heeded) => deps.sound(src, heeded), on), pagePlaying: turn.pagePlaying });
  const relay = browser.relay((said) => {
    for (const heard of handedOf(said)) void desk.hear(heard, true);
  });

  function close(): void {
    stay();
    desk.close();
    relay.close();
  }

  const stay = browser.leaving(() => {
    const left = desk.left();

    // Closed first, so it no longer answers the tabs' claims that it has what it hands over.
    desk.close();

    if (left.length > 0) relay.post(left);

    relay.close();
  });

  return { desk, close };
}

/** The briefings another tab handed over; what does not read as one, as a tab of another build may say, is none. */
export function handedOf(said: unknown): HeardBriefing[] {
  return Array.isArray(said) ? said.filter(isHeard) : [];
}

function isHeard(said: unknown): said is HeardBriefing {
  if (typeof said !== "object" || said === null) return false;

  const { id, chatId, messageId, at, title, speech } = said as Record<string, unknown>;

  return (
    typeof id === "number" &&
    typeof chatId === "number" &&
    (messageId === null || typeof messageId === "string") &&
    typeof at === "number" &&
    (title === null || typeof title === "string") &&
    typeof speech === "boolean"
  );
}

interface Turn {
  /** The sound made, heard only while it has the turn. */
  sound: (make: (on: SoundHandlers) => BriefingSound, on: SoundHandlers) => BriefingSound;
  /** Whether the page plays a sound of its own or this desk waits for the turn: either holds a briefing back. */
  pagePlaying: () => boolean;
}

// One desk's hold on the browser's turn. `resume` plays the briefing the desk holds back.
function turnOf(locks: SharedBrowser["locks"], pagePlaying: () => boolean, resume: () => void): Turn {
  let waiting = false;
  // Whether the sound given the turn just now was asked for over the page's own sound, as a press asks.
  let overPage = false;

  function sound(make: (on: SoundHandlers) => BriefingSound, on: SoundHandlers): BriefingSound {
    let request: { abort: AbortController; overPage: boolean } | null = null;
    let giveBack: (() => void) | null = null;
    let started = false;
    // Whether the browser refused to start it until a press.
    let refused = false;

    const inner = make({
      ...on,
      playing: () => {
        if (inner.muted || giveBack !== null) on.playing();
        // Started past this one, as a media key starts it.
        else if (!inner.paused) wait();
      },
      // A browser tells a pause a moment after it was made, by when the sound may wait for the turn or play again.
      paused: () => {
        if (request !== null || !inner.paused) return;

        leave();
        on.paused();
      },
      ended: () => {
        leave();
        on.ended();
      },
      failed: () => {
        leave();
        on.failed();
      }
    });

    function leave(): void {
      if (request !== null) {
        request.abort.abort();
        request = null;
        waiting = false;
      }

      giveBack?.();
      giveBack = null;
    }

    function wait(): void {
      if (request === null) ask();
      else request.overPage ||= pagePlaying();

      inner.pause();
      on.waits();
    }

    function ask(): void {
      const mine = { abort: new AbortController(), overPage: pagePlaying() };

      request = mine;
      waiting = true;
      locks.request(TURN, { signal: mine.abort.signal }, () => (request === mine ? new Promise<void>(take) : undefined)).catch(() => {
        if (request !== mine) return;

        leave();
        on.failed();
      });
    }

    function take(done: () => void): void {
      overPage = request?.overPage ?? false;
      request = null;
      waiting = false;
      giveBack = done;
      started = false;
      resume();
      overPage = false;

      // The page's own sound came first, and the desk asks again once that stops.
      if (!started) leave();
    }

    return {
      get paused() {
        return inner.paused;
      },
      get muted() {
        return inner.muted;
      },
      set muted(silent) {
        inner.muted = silent;

        if (silent) leave();
        else if (!inner.paused && giveBack === null) wait();
      },
      play: async () => {
        if (!inner.muted && giveBack === null) {
          wait();

          // The press is over by the time the turn comes, so it is spent on the sound here, which starts nothing.
          if (refused) {
            void inner.play().catch(() => undefined);
            inner.pause();
          }

          throw new DOMException("another voice has the turn", "AbortError");
        }

        started = true;

        try {
          await inner.play();
        } catch (error) {
          refused = (error as { name?: unknown } | null)?.name === "NotAllowedError";

          if (inner.paused) leave();

          throw error;
        }
      },
      pause: () => inner.pause(),
      levels: (into) => inner.levels(into),
      position: () => inner.position(),
      release: () => {
        leave();
        inner.release();
      }
    };
  }

  return { sound, pagePlaying: () => waiting || (!overPage && pagePlaying()) };
}
