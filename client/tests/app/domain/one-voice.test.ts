import { describe, expect, test } from "bun:test";

import { BriefingDesk } from "../../../apps/web/app/domain/briefing";
import { handedOf, oneVoice } from "../../../apps/web/app/domain/one-voice";

import type { BriefingShown, BriefingSound, ClaimWord, DeskDeps, HeardBriefing, SoundHandlers } from "../../../apps/web/app/domain/briefing";
import type { SharedBrowser } from "../../../apps/web/app/domain/one-voice";

// One voice at a time in one browser (docs/web.md, 「Messages」, the briefing's player): real desks stand as the tabs of
// a stand-in browser that shares the lock, the channels and the heard log, and the test lets each wait pass.

const NOW = 1_800_000_000_000;

// A sound that tells a pause a moment after it was made, as a browser's element does.
class TabSound implements BriefingSound {
  paused = true;
  muted = false;
  started = 0;
  private released = false;

  constructor(readonly id: string, private readonly on: SoundHandlers, private readonly refuses: () => boolean) {}

  async play(): Promise<void> {
    if (this.refuses()) throw Object.assign(new Error("nobody pressed"), { name: "NotAllowedError" });

    this.paused = false;
    await Promise.resolve();

    if (this.paused) throw Object.assign(new Error("cut short"), { name: "AbortError" });

    this.started += 1;
    this.on.playing();
  }

  pause(): void {
    if (this.paused) return;

    this.paused = true;
    queueMicrotask(() => {
      if (!this.released) this.on.paused();
    });
  }

  end(): void {
    this.paused = true;
    this.on.ended();
  }

  release(): void {
    this.released = true;
  }

  position(): null {
    return null;
  }

  levels(): boolean {
    return false;
  }
}

async function settled(): Promise<void> {
  for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
}

interface Tab {
  desk: BriefingDesk;
  sounds: TabSound[];
  shown: () => BriefingShown | null;
  at: { rank: number; muted: boolean; page: boolean; refuses: boolean };
  leave: () => void;
}

function standInBrowser(locked = true) {
  const log = new Set<string>();
  const tabs: Tab[] = [];
  const claims = new Map<number, (word: ClaimWord) => void>();
  const relays = new Map<number, (said: unknown) => void>();
  let waits: (() => void)[] = [];
  let last: Promise<unknown> = Promise.resolve();

  // Grants the lock to one at a time in the order asked, and never within the asking call.
  const locks = {
    request: (_name: string, options: LockOptions, granted: LockGrantedCallback<unknown>) => {
      const before = last;
      const run = (async () => {
        await before;
        options.signal?.throwIfAborted();

        return await granted(null);
      })();

      last = run.catch(() => undefined);

      return run;
    }
  } as SharedBrowser["locks"];

  function toOthers<Said>(all: Map<number, (said: Said) => void>, own: number, said: Said): void {
    for (const [tab, hear] of [...all]) if (tab !== own) hear(said);
  }

  function open(): Tab {
    const index = tabs.length;
    const at = { rank: index, muted: false, page: false, refuses: false };
    const sounds: TabSound[] = [];
    let shown: BriefingShown | null = null;
    let leave = (): void => undefined;
    const deps: DeskDeps = {
      t: (key: string) => key,
      shown: { read: () => shown, write: (next) => (shown = next) },
      sound: (src, on) => {
        const sound = new TabSound(src, on, () => at.refuses);

        sounds.push(sound);
        return sound;
      },
      src: String,
      players: () => [],
      pagePlaying: () => at.page,
      muted: () => at.muted,
      talkHeld: async () => false,
      sounds: () => undefined,
      channel: (hear) => {
        claims.set(index, hear);

        return { post: (word) => toOthers(claims, index, word), close: () => void claims.delete(index) };
      },
      log: { has: (key) => log.has(key), add: (key) => void log.add(key) },
      tab: `tab-${index}`,
      rank: () => at.rank,
      now: () => NOW,
      wait: () => new Promise((resolve) => waits.push(resolve)),
      failed: (error) => {
        throw error;
      }
    };
    const shared: SharedBrowser = {
      locks,
      relay: (receive) => {
        relays.set(index, receive);

        return { post: (left) => toOthers<unknown>(relays, index, left), close: () => void relays.delete(index) };
      },
      leaving: (gone) => {
        leave = gone;

        return () => undefined;
      }
    };
    const { desk } = oneVoice((made) => new BriefingDesk(made), deps, locked ? shared : null);
    const tab: Tab = { desk, sounds, shown: () => shown, at, leave: () => leave() };

    tabs.push(tab);
    return tab;
  }

  async function pass(): Promise<void> {
    const due = waits;

    waits = [];
    for (const go of due) go();
    await settled();
  }

  return {
    open,
    pass,
    // Every open tab hears the briefing and they agree which of them plays it.
    tell: async (id: number, chatId: number) => {
      for (const tab of tabs) if (claims.has(tabs.indexOf(tab))) void tab.desk.hear(heardOf(id, chatId));

      await pass();
    },
    // What is heard this moment, over every tab.
    aloud: () => tabs.flatMap((tab) => tab.sounds.filter((sound) => !sound.paused && !sound.muted).map((sound) => sound.id)),
    end: async () => {
      tabs.flatMap((tab) => tab.sounds).find((sound) => !sound.paused && !sound.muted)?.end();
      await settled();
      await pass();
      await pass();
    },
    starts: (id: number) => tabs.flatMap((tab) => tab.sounds).filter((sound) => sound.id === String(id)).reduce((sum, sound) => sum + sound.started, 0)
  };
}

function heardOf(id: number, chatId: number): HeardBriefing {
  return { id, chatId, messageId: null, at: NOW - 1_000, title: null, speech: false };
}

// Two tabs, the first playing briefing 1 of room 1 and the second holding briefing 2 of room 2.
async function twoTabs(locked = true) {
  const browser = standInBrowser(locked);
  const first = browser.open();
  const second = browser.open();

  await browser.tell(1, 1);
  second.at.rank = -0.1;
  await browser.tell(2, 2);

  return { browser, first, second };
}

describe("briefings in two tabs of one browser", () => {
  test("are heard one after the other, each once", async () => {
    const { browser, second } = await twoTabs();

    expect(browser.aloud()).toEqual(["1"]);
    expect(second.shown()?.phase).toBe("paused");

    await browser.end();
    expect(browser.aloud()).toEqual(["2"]);
    expect(second.shown()?.phase).toBe("playing");

    await browser.end();
    expect(browser.aloud()).toEqual([]);
    expect([browser.starts(1), browser.starts(2)]).toEqual([1, 1]);
  });

  test("of one room stand in the tab that has that room, in order, though another tab is looked at", async () => {
    const { browser, first } = await twoTabs();

    await browser.tell(3, 1);

    expect(first.desk.queued()).toEqual(["briefing:3"]);
  });

  test("move on as the one heard is paused, which waits its turn again when pressed", async () => {
    const { browser, first } = await twoTabs();

    first.shown()?.pause();
    await settled();
    expect(first.shown()?.phase).toBe("paused");
    expect(browser.aloud()).toEqual(["2"]);

    first.shown()?.play();
    await settled();
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    expect(browser.aloud()).toEqual(["1"]);
  });

  test("move on past one the browser refuses to start", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    first.at.refuses = true;
    await browser.tell(1, 1);
    expect(first.shown()?.phase).toBe("blocked");

    second.at.rank = -0.1;
    await browser.tell(2, 2);
    expect(browser.aloud()).toEqual(["2"]);

    first.at.refuses = false;
    first.shown()?.play();
    await settled();
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    expect(browser.aloud()).toEqual(["1"]);
  });

  test("waiting is dropped with a stop, and the turn passes to the one behind it", async () => {
    const { browser, second } = await twoTabs();
    const third = browser.open();

    third.at.rank = -0.2;
    await browser.tell(3, 3);
    second.shown()?.stop();
    await browser.end();

    expect(browser.aloud()).toEqual(["3"]);
    expect(browser.starts(2)).toBe(0);
  });

  test("overlap where the browser has no locks, each tab playing its own", async () => {
    const { browser } = await twoTabs(false);

    expect(browser.aloud()).toEqual(["1", "2"]);
  });
});

describe("a tab that closes", () => {
  test("hands on what nobody has heard, once and in order, and not the one it was playing", async () => {
    const { browser, first, second } = await twoTabs();

    await browser.tell(3, 1);
    await browser.tell(4, 1);
    first.leave();
    await settled();
    await browser.pass();

    expect(second.desk.queued()).toEqual(["briefing:3", "briefing:4"]);
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    await browser.end();
    expect(browser.aloud()).toEqual(["4"]);
    expect([1, 2, 3, 4].map(browser.starts)).toEqual([1, 1, 1, 1]);
  });

  test("hands on the one still waiting for its turn", async () => {
    const { browser, first, second } = await twoTabs();

    second.leave();
    await settled();
    await browser.pass();

    expect(first.desk.queued()).toEqual(["briefing:2"]);
  });

  test("is heard only in words that read as briefings", () => {
    const heard = heardOf(1, 1);

    expect(handedOf([heard, { ...heard, id: "1" }, null])).toEqual([heard]);
    expect(handedOf({ left: [heard] })).toEqual([]);
  });
});

describe("a muted device", () => {
  test("plays its briefing silently without waiting, and one unmuted under another tab's voice waits", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    await browser.tell(1, 1);
    second.at.muted = true;
    second.at.rank = -0.1;
    await browser.tell(2, 2);

    expect(second.sounds[0]?.paused).toBe(false);
    expect(browser.aloud()).toEqual(["1"]);

    second.at.muted = false;
    second.desk.followMute();
    await settled();
    expect(browser.aloud()).toEqual(["1"]);

    first.at.muted = true;
    first.desk.followMute();
    await settled();
    expect(browser.aloud()).toEqual(["2"]);
  });
});

describe("the page's own sound", () => {
  test("holds back a briefing whose turn has come, which keeps no turn meanwhile", async () => {
    const { browser, second } = await twoTabs();
    const third = browser.open();

    third.at.rank = -0.2;
    await browser.tell(3, 3);
    second.at.page = true;
    await browser.end();
    expect(browser.aloud()).toEqual(["3"]);

    second.at.page = false;
    second.desk.resume();
    await browser.end();
    expect(browser.aloud()).toEqual(["2"]);
  });

  test("gives way to a briefing pressed for while it waited its turn", async () => {
    const { browser, second } = await twoTabs();

    second.at.page = true;
    second.shown()?.play();
    await browser.end();

    expect(browser.aloud()).toEqual(["2"]);
  });
});
