import { describe, expect, test } from "bun:test";

import { BRIEFING_PAUSE_MS, BRIEFING_SETTLE_MS, BRIEFING_TRIAL_KEY, BriefingDesk, CLAIM_MS, HEARD_KEPT, HEARD_KEPT_MS, keptHeard, TALK_AWAY_MS, TALK_WAIT_MS } from "../../../apps/web/app/domain/briefing";
import { END_READ_MS, offerOf, oneVoice, STILL_MS, UNPLAYED_MS } from "../../../apps/web/app/domain/one-voice";

import { BRIEFING_SHOWN_MS } from "../../../apps/web/shared/config";

import type { BriefingShown, BriefingSound, ClaimWord, DeskDeps, HeardBriefing, SoundHandlers } from "../../../apps/web/app/domain/briefing";
import type { SharedBrowser } from "../../../apps/web/app/domain/one-voice";

// One voice at a time in one browser (docs/web.md, 「Messages」, the briefing's player): real desks stand as the tabs of
// a stand-in browser that shares the lock, the channels, the heard log and a clock the test moves.

const NOW = 1_800_000_000_000;

// How a sound's data comes: `flows` starts it and keeps it moving, `ready` is what the browser says of it meanwhile.
interface Coming {
  flows: boolean;
  ready: boolean;
}

// A sound that tells a pause a moment after it was made, as a browser's element does, and whose start waits for data.
class TabSound implements BriefingSound {
  paused = true;
  muted = false;
  started = 0;
  atEnd = false;
  flows: boolean;
  ready: boolean;
  private released = false;
  private begin: (() => void) | null = null;
  // Whether it was once played within a press, after which a browser that asks for one starts it at any time.
  private pressed = false;

  constructor(readonly id: string, private readonly on: SoundHandlers, private readonly at: Tab["at"], coming: Coming) {
    this.flows = coming.flows;
    this.ready = coming.ready;
  }

  async play(): Promise<void> {
    this.pressed ||= this.at.pressing;

    if (this.at.refuses || (this.at.needsPress && !this.pressed)) throw Object.assign(new Error("nobody pressed"), { name: "NotAllowedError" });

    this.paused = false;
    this.atEnd = false;
    await Promise.resolve();

    if (!this.paused && !this.flows) await new Promise<void>((begin) => (this.begin = begin));
    if (this.paused) throw Object.assign(new Error("cut short"), { name: "AbortError" });

    this.started += 1;
    this.on.playing();
  }

  pause(): void {
    if (this.paused) return;

    this.paused = true;
    this.begin?.();
    queueMicrotask(() => {
      if (!this.released) this.on.paused();
    });
  }

  move(): void {
    this.on.moved?.(true);
  }

  // More of its data comes, and none of it plays.
  trickle(): void {
    this.on.moved?.(false);
  }

  // Its data stops coming.
  stall(): void {
    this.flows = false;
    this.ready = false;
  }

  // Its data, all of it played, is told complete, which a browser may tell as ready again or not at all.
  complete(told: boolean): void {
    this.atEnd = true;
    this.ready = true;
    this.flows = true;
    if (told) this.on.ready?.();
  }

  // Its data comes.
  arrive(): void {
    this.flows = true;
    this.ready = true;
    this.on.ready?.();
    this.begin?.();
  }

  end(): void {
    this.paused = true;
    this.atEnd = true;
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
  // The briefings waiting behind the one standing, as the screens are told of them.
  queued: () => string[];
  at: { rank: number; muted: boolean; page: boolean; refuses: boolean; needsPress: boolean; pressing: boolean; talk: boolean; talking: boolean; answersIn: number; deaf: boolean; coming: Coming };
  leave: () => void;
  // The browser freezes the tab: its page is told, and then nothing of it runs until it thaws. A deaf one never hears
  // what the others said meanwhile.
  freeze: () => void;
  thaw: () => void;
  // The reader comes to look at the tab.
  show: () => void;
}

type Browser = ReturnType<typeof standInBrowser>;

function standInBrowser(locked = true) {
  let log: string | null = null;
  const tabs: Tab[] = [];
  const claims = new Map<number, (word: ClaimWord) => void>();
  const relays = new Map<number, (said: unknown) => void>();
  let clock = NOW;
  let waits: { tab: number; at: number; go: () => void }[] = [];
  // What waits to run in each frozen tab.
  const frozen = new Map<number, (() => void)[]>();
  let last: Promise<unknown> = Promise.resolve();

  // Grants the lock to one at a time in the order asked, and never within the asking call.
  const locksOf = (tab: number) => ({
    request: (_name: string, options: LockOptions, granted: LockGrantedCallback<unknown>) => {
      const before = last;
      const run = (async () => {
        await before;
        options.signal?.throwIfAborted();
        await new Promise<void>((go) => runIn(tab, go));

        return await granted(null);
      })();

      last = run.catch(() => undefined);

      return run;
    }
  }) as SharedBrowser["locks"];

  function runIn(tab: number, act: () => void): void {
    const held = frozen.get(tab);

    if (held === undefined) act();
    else held.push(act);
  }

  function toOthers<Said>(all: Map<number, (said: Said) => void>, own: number, said: Said): void {
    for (const [tab, hear] of [...all]) {
      if (tab !== own && !(frozen.has(tab) && tabs[tab]?.at.deaf)) runIn(tab, () => hear(said));
    }
  }

  function open(talking = false): Tab {
    const index = tabs.length;
    const at = { rank: index, muted: false, page: false, refuses: false, needsPress: false, pressing: false, talk: false, talking, answersIn: 0, deaf: false, coming: { flows: true, ready: true } };
    const sounds: TabSound[] = [];
    let shown: BriefingShown | null = null;
    let queued: string[] = [];
    let leave = (): void => undefined;
    let freezes = (): void => undefined;
    let thaws = (): void => undefined;
    let shows = (): void => undefined;
    const wait = (ms: number): Promise<void> => new Promise((go) => waits.push({ tab: index, at: clock + ms, go }));
    const deps: DeskDeps = {
      t: (key: string) => key,
      shown: { read: () => shown, write: (next) => (shown = next) },
      queued: (keys) => (queued = keys),
      sound: (src, on) => {
        const sound = new TabSound(src, on, at, at.coming);

        sounds.push(sound);
        return sound;
      },
      src: String,
      players: () => [],
      pagePlaying: () => at.page,
      muted: () => at.muted,
      talking: () => at.talking,
      talkHeld: async () => {
        if (at.answersIn > 0) await wait(at.answersIn);

        return at.talk;
      },
      sounds: () => undefined,
      channel: (hear) => {
        claims.set(index, hear);

        return { post: (word) => toOthers(claims, index, word), close: () => void claims.delete(index) };
      },
      log: { has: (key) => key in keptHeard(log, clock), add: (key, at) => (log = JSON.stringify({ ...keptHeard(log, clock), [key]: at })) },
      tab: `tab-${index}`,
      rank: () => at.rank,
      now: () => clock,
      wait,
      failed: (error) => {
        throw error;
      }
    };
    const shared: SharedBrowser = {
      locks: locksOf(index),
      relay: (receive) => {
        relays.set(index, receive);

        return { post: (word) => toOthers<unknown>(relays, index, word), close: () => void relays.delete(index) };
      },
      leaving: (gone) => {
        leave = gone;

        return () => undefined;
      },
      freezing: (freeze, thaw) => {
        freezes = freeze;
        thaws = thaw;

        return () => undefined;
      },
      visible: () => at.rank < 2,
      showing: (shown) => {
        shows = shown;

        return () => undefined;
      }
    };
    const { desk } = oneVoice((made) => new BriefingDesk(made), deps, locked ? shared : null);
    const tab: Tab = { desk, sounds, shown: () => shown, queued: () => queued, at, leave: () => leave(), freeze, thaw, show: () => shows() };

    // Told twice, as a page kept for the back button is.
    function freeze(): void {
      frozen.set(index, []);
      freezes();
      freezes();
    }

    function thaw(): void {
      const held = frozen.get(index) ?? [];

      frozen.delete(index);
      thaws();
      thaws();
      for (const act of held) act();
    }

    tabs.push(tab);
    return tab;
  }

  // Lets the time pass, each wait ending at its own moment and every sound whose data flows moving on until then.
  async function pass(ms: number): Promise<void> {
    const until = clock + ms;

    for (;;) {
      const next = waits.filter(({ tab, at }) => at <= until && !frozen.has(tab)).sort((one, two) => one.at - two.at)[0];

      clock = Math.max(clock, next?.at ?? until);
      for (const sound of tabs.flatMap((tab) => tab.sounds)) if (!sound.paused && sound.flows) sound.move();
      if (next === undefined) return;

      waits = waits.filter((wait) => wait !== next);
      next.go();
      await settled();
    }
  }

  return {
    open,
    pass,
    // The tab looked at, every other one hidden.
    look: (at: Tab) => {
      for (const tab of tabs) tab.at.rank = tab === at ? 0 : 2;
    },
    // Every open tab hears the briefing and they agree which of them plays it.
    tell: async (id: number, chatId: number) => {
      for (const tab of tabs) if (claims.has(tabs.indexOf(tab))) void tab.desk.hear(heardOf(id, chatId, clock - 1_000));

      await pass(CLAIM_MS);
    },
    // How many entries the log of what the browser has played holds.
    logged: () => Object.keys(keptHeard(log, clock)).length,
    // What is heard this moment, over every tab.
    aloud: () => tabs.flatMap((tab) => tab.sounds.filter((sound) => !sound.paused && !sound.muted).map((sound) => sound.id)),
    end: async () => {
      tabs.flatMap((tab) => tab.sounds).find((sound) => !sound.paused && !sound.muted)?.end();
      await settled();
      await pass(BRIEFING_SETTLE_MS + BRIEFING_PAUSE_MS);
    },
    starts: (id: number) => tabs.flatMap((tab) => tab.sounds).filter((sound) => sound.id === String(id)).reduce((sum, sound) => sum + sound.started, 0)
  };
}

function heardOf(id: number, chatId: number, at = NOW - 1_000): HeardBriefing {
  return { id, chatId, messageId: null, at, title: null, speech: false };
}

// Two tabs, the first playing briefing 1 of room 1 and the second holding briefing 2 of room 2.
async function twoTabs(locked = true, coming: Coming = { flows: true, ready: true }) {
  const browser = standInBrowser(locked);
  const first = browser.open();

  first.at.coming = coming;

  const second = browser.open();

  await browser.tell(1, 1);
  browser.look(second);
  await browser.tell(2, 2);

  return { browser, first, second };
}

describe("briefings in two tabs of one browser", () => {
  test("are heard one after the other, each once", async () => {
    const { browser, second } = await twoTabs();

    expect(browser.aloud()).toEqual(["1"]);
    expect(second.shown()?.phase).toBe("waiting");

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

    browser.look(second);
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

    browser.look(third);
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

  test("come to the tab looked at where the browser has no locks, though another tab has the room", async () => {
    const { browser, first, second } = await twoTabs(false);

    await browser.tell(3, 1);

    expect(first.desk.queued()).toEqual([]);
    expect(second.desk.queued()).toEqual(["briefing:3"]);
  });
});

// A tab playing briefing 1 of room 1 with briefing 2 of it waiting, and another tab with nothing.
async function oneRoom() {
  const browser = standInBrowser();
  const first = browser.open();

  await browser.tell(1, 1);
  await browser.tell(2, 1);

  return { browser, first };
}

describe("a tab whose briefing has stopped", () => {
  test("leaves its room to another tab, what waited and what comes, in order and each once", async () => {
    const { browser, first } = await oneRoom();
    const second = browser.open();

    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);
    expect(browser.aloud()).toEqual(["2"]);
    expect(first.desk.queued()).toEqual([]);

    await browser.tell(3, 1);
    expect(second.desk.queued()).toEqual(["briefing:3"]);

    await browser.end();
    expect(browser.aloud()).toEqual(["3"]);

    await browser.end();
    expect([1, 2, 3].map(browser.starts)).toEqual([1, 1, 1]);
  });

  test("does so where the browser refuses to start it too", async () => {
    const { browser, first } = await oneRoom();

    browser.open();
    await browser.tell(3, 1);
    first.at.refuses = true;
    await browser.end();
    expect(first.shown()?.phase).toBe("blocked");

    await browser.pass(CLAIM_MS);
    expect(browser.aloud()).toEqual(["3"]);
    await browser.tell(4, 1);
    await browser.end();
    expect(browser.aloud()).toEqual(["4"]);
  });

  test("keeps what waited in its place where no other tab takes it", async () => {
    const { browser, first } = await oneRoom();

    await browser.tell(3, 1);
    first.shown()?.pause();
    await settled();
    await browser.tell(4, 1);
    expect(first.desk.queued()).toEqual(["briefing:2", "briefing:3", "briefing:4"]);

    first.shown()?.play();
    await settled();
    await browser.end();
    expect(browser.aloud()).toEqual(["2"]);
  });

  test("does not take its room back as it plays on", async () => {
    const { browser, first } = await oneRoom();
    const second = browser.open();

    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);
    first.shown()?.play();
    await settled();
    await browser.tell(3, 1);

    expect(browser.aloud()).toEqual(["2"]);
    expect(second.desk.queued()).toEqual(["briefing:3"]);
  });

  test("plays nothing of what it offered once listening is stopped there", async () => {
    const { browser, first } = await oneRoom();

    first.shown()?.pause();
    await settled();
    first.shown()?.stop();
    await browser.pass(BRIEFING_SETTLE_MS + BRIEFING_PAUSE_MS);

    expect(first.shown()).toBeNull();
    expect(browser.starts(2)).toBe(0);
  });

  test("keeps what has waited longer than a briefing is shown, and hands on what is newer", async () => {
    const { browser, first } = await oneRoom();

    await browser.pass(BRIEFING_SHOWN_MS);
    await browser.tell(3, 1);
    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);

    const second = browser.open();

    await browser.pass(CLAIM_MS);
    expect(browser.aloud()).toEqual(["3"]);
    expect(second.queued()).toEqual([]);
    expect(first.queued()).toEqual(["briefing:2"]);
  });

  test("keeps the old before the new where no other tab takes what it hands on", async () => {
    const { browser, first } = await oneRoom();

    await browser.pass(BRIEFING_SHOWN_MS);
    await browser.tell(3, 1);
    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);

    expect(first.queued()).toEqual(["briefing:2", "briefing:3"]);
  });

  test("writes nothing more into the log for the old ones it keeps, however often another tab is shown", async () => {
    const { browser, first } = await oneRoom();
    const second = browser.open();

    await browser.pass(BRIEFING_SHOWN_MS);
    first.shown()?.pause();
    await settled();

    const logged = browser.logged();

    for (let shows = 0; shows < 3; shows += 1) {
      second.show();
      await browser.pass(CLAIM_MS);
    }

    expect(browser.logged()).toBe(logged);
    expect(first.queued()).toEqual(["briefing:2"]);
  });

  test("hands on a spoken line before the summary after it, however late the talk is answered for", async () => {
    const browser = standInBrowser();
    const first = browser.open();

    await browser.tell(1, 1);
    void first.desk.hear({ ...heardOf(2, 1), speech: true });
    void first.desk.hear(heardOf(3, 1));
    await browser.pass(CLAIM_MS);

    const second = browser.open();

    second.at.answersIn = 1_000;
    first.shown()?.pause();
    await settled();
    await browser.pass(1_000);

    expect(browser.aloud()).toEqual(["2"]);
    expect(second.queued()).toEqual(["briefing:3"]);
  });

  test("keeps what comes from a hidden tab that never sounded, which has it in order once it is looked at", async () => {
    const { browser, first } = await oneRoom();
    const second = browser.open();

    browser.look(first);
    first.shown()?.pause();
    await settled();
    await browser.tell(3, 1);
    expect(browser.aloud()).toEqual([]);
    expect(first.queued()).toEqual(["briefing:2", "briefing:3"]);

    browser.look(second);
    second.show();
    await browser.pass(CLAIM_MS);
    expect(browser.aloud()).toEqual(["2"]);
    expect(second.queued()).toEqual(["briefing:3"]);

    // Hidden again, it has sounded and takes what the stopped tab leaves.
    await browser.end();
    await browser.end();
    browser.look(first);
    await browser.tell(4, 1);
    expect(browser.aloud()).toEqual(["4"]);
  });

  test("hands on one that was still being claimed for it as it stopped", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    await browser.tell(1, 1);
    for (const { desk } of [first, second]) void desk.hear(heardOf(2, 1));
    await browser.pass(CLAIM_MS - 1);
    first.shown()?.pause();
    await settled();
    await browser.pass(1 + CLAIM_MS);

    expect(browser.aloud()).toEqual(["2"]);
    expect(first.desk.queued()).toEqual([]);
  });

  test("keeps the order of what it offered and what was still being claimed, where both come back", async () => {
    const { browser, first } = await oneRoom();

    void first.desk.hear(heardOf(3, 1));
    await browser.pass(CLAIM_MS - 100);
    first.shown()?.pause();
    await settled();
    await browser.pass(2 * CLAIM_MS);

    expect(first.desk.queued()).toEqual(["briefing:2", "briefing:3"]);
  });

  test("starts nothing ahead of what it offered where its own briefing goes meanwhile", async () => {
    const browser = standInBrowser();
    const tab = browser.open();

    await browser.tell(1, 1);
    await browser.tell(2, 2);
    void tab.desk.hear(heardOf(3, 2));
    await browser.pass(CLAIM_MS - 100);
    tab.shown()?.pause();
    await settled();
    tab.desk.silence({ chatId: 1, at: NOW });
    await browser.pass(CLAIM_MS + BRIEFING_PAUSE_MS);

    expect(browser.aloud()).toEqual(["2"]);
    expect(tab.desk.queued()).toEqual(["briefing:3"]);
  });

  test("has an offer played once though a tab hears of it after another took it", async () => {
    const { browser, first } = await oneRoom();
    const second = browser.open();
    const late = browser.open();

    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);
    expect(second.sounds).toHaveLength(1);

    void late.desk.hear(heardOf(2, 1), "tab-0:1");
    await browser.pass(CLAIM_MS);
    expect(late.sounds).toEqual([]);
  });

  test("keeps what waits while the page plays a sound of its own, and offers it after that", async () => {
    const { browser, first } = await oneRoom();
    const second = browser.open();

    first.at.page = true;
    first.shown()?.pause();
    await settled();
    await browser.tell(3, 1);
    expect(browser.aloud()).toEqual([]);
    expect(first.desk.queued()).toEqual(["briefing:2", "briefing:3"]);

    first.at.page = false;
    first.desk.resume();
    await browser.pass(CLAIM_MS);
    expect(browser.aloud()).toEqual(["2"]);
    expect(second.desk.queued()).toEqual(["briefing:3"]);
  });

  test("offers what came back to it to a tab that opens, before anything newer", async () => {
    const { browser, first } = await oneRoom();

    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);

    const second = browser.open();

    await browser.tell(3, 1);
    expect(browser.aloud()).toEqual(["2"]);
    expect(second.desk.queued()).toEqual(["briefing:3"]);
  });

  test.each([
    ["is stopped for good", (tab: Tab) => tab.shown()?.stop()],
    ["plays on", (tab: Tab) => tab.shown()?.play()]
  ])("offers it again as the briefing of another stopped tab %s", async (_how, moves) => {
    const { browser, first } = await oneRoom();
    const second = browser.open();

    second.at.rank = 1;
    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);
    expect(browser.aloud()).toEqual(["2"]);

    await browser.tell(3, 1);
    second.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);
    expect(first.desk.queued()).toEqual(["briefing:3"]);

    moves(second);
    await settled();
    await browser.pass(CLAIM_MS);
    expect(first.desk.queued()).toEqual([]);

    if (browser.aloud()[0] === "2") await browser.end();
    expect(browser.aloud()).toEqual(["3"]);
    expect(browser.starts(3)).toBe(1);
  });
});

describe("a tab in a live talk", () => {
  test.each([
    ["opens", async (browser: Browser) => void browser.open(true)],
    ["has its own stopped briefing stopped for good", async (browser: Browser) => {
      const tab = browser.open(true);

      browser.look(tab);
      await browser.tell(3, 3);
      tab.shown()?.pause();
      await settled();
      tab.shown()?.stop();
    }]
  ])("says nothing of being free where it %s, so what another tab has waiting stays there", async (_how, moves) => {
    const { browser, first } = await oneRoom();

    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);
    expect(first.queued()).toEqual(["briefing:2"]);

    await moves(browser);
    await browser.pass(CLAIM_MS);
    expect(first.queued()).toEqual(["briefing:2"]);
  });
});

describe("a briefing the engine stopped", () => {
  test("does not play where the stop comes once its tab won it back and before all it offered is settled", async () => {
    const { browser, first } = await oneRoom();

    first.at.answersIn = 1_000;
    void first.desk.hear({ ...heardOf(3, 2), speech: true });
    await browser.pass(CLAIM_MS + 1_000);
    expect(first.queued()).toEqual(["briefing:2", "briefing:3"]);

    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS + 100);
    first.desk.silence({ chatId: 1, at: NOW });
    await browser.pass(1_000 + BRIEFING_PAUSE_MS);

    expect(browser.aloud()).toEqual(["3"]);
    expect(first.queued()).toEqual([]);
  });

  test("does not play where its tab was frozen past the time a briefing is shown and hears of the stop as it claims it", async () => {
    const { browser, first } = await oneRoom();

    first.freeze();
    await browser.pass(BRIEFING_SHOWN_MS + 60_000);
    first.thaw();
    first.desk.silence({ chatId: 1, at: NOW + 1_000 });
    await browser.pass(2 * CLAIM_MS + BRIEFING_PAUSE_MS);

    expect(browser.starts(2)).toBe(0);
    expect(first.shown()).toBeNull();
  });
});

describe("the turn of a briefing that is over", () => {
  test.each([
    ["ends", (tab: Tab) => tab.sounds[0]?.end()],
    ["is stopped", (tab: Tab) => tab.shown()?.stop()]
  ])("passes to another tab a breath after it %s", async (_how, over) => {
    const { browser, first } = await twoTabs();

    over(first);
    await browser.pass(BRIEFING_PAUSE_MS - 1);
    expect(browser.aloud()).toEqual([]);

    await browser.pass(1);
    expect(browser.aloud()).toEqual(["2"]);
  });
});

describe("a sound that makes no progress", () => {
  test("gives its turn up where it never came, and waits its turn again once it comes", async () => {
    const { browser, first } = await twoTabs(true, { flows: false, ready: false });

    await browser.pass(STILL_MS - CLAIM_MS - 1);
    expect(browser.aloud()).toEqual(["1"]);

    await browser.pass(1);
    expect(browser.aloud()).toEqual(["2"]);
    expect(first.shown()?.phase).toBe("paused");

    first.sounds[0]?.arrive();
    await settled();
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    expect(browser.aloud()).toEqual(["1"]);
    expect(first.shown()?.phase).toBe("playing");
  });

  test("gives its turn up where it stops midway, and one started again from outside waits too", async () => {
    const { browser, first } = await twoTabs();
    const [sound] = first.sounds;

    sound?.stall();
    await browser.pass(STILL_MS);
    expect(browser.aloud()).toEqual(["2"]);

    if (sound !== undefined) sound.flows = true;
    void sound?.play();
    await settled();
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    expect(browser.aloud()).toEqual(["1"]);
  });

  test("keeps its turn while it still moves now and then", async () => {
    const { browser, first } = await twoTabs();

    first.sounds[0]?.stall();

    for (let moves = 0; moves < 3; moves += 1) {
      await browser.pass(STILL_MS - 1_000);
      first.sounds[0]?.move();
      expect(browser.aloud()).toEqual(["1"]);
    }
  });

  test("gives its turn up for good where its data only trickles in and none of it plays", async () => {
    const { browser, first } = await twoTabs(true, { flows: false, ready: true });
    const trickle = async (ms: number): Promise<void> => {
      for (let left = ms; left > 0; left -= 1_000) {
        first.sounds[0]?.trickle();
        await browser.pass(Math.min(left, 1_000));
      }
    };

    await trickle(UNPLAYED_MS - CLAIM_MS - 1);
    expect(browser.aloud()).toEqual(["1"]);

    await trickle(1);
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    await trickle(UNPLAYED_MS);
    expect(browser.aloud()).toEqual([]);
  });

  test("asks again at once where the browser calls it ready, and no more after a turn it never moved in", async () => {
    const { browser, first } = await twoTabs(true, { flows: false, ready: true });

    first.sounds[0]?.move();
    await browser.pass(STILL_MS);
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    expect(browser.aloud()).toEqual(["1"]);

    await browser.pass(STILL_MS);
    expect(browser.aloud()).toEqual([]);

    await browser.pass(STILL_MS);
    expect(browser.aloud()).toEqual([]);
  });

  test("asks again as its tab is shown, where a hidden one's sound stood still though ready", async () => {
    const { browser, first } = await twoTabs(true, { flows: false, ready: true });

    await browser.pass(STILL_MS);
    await browser.end();
    expect(browser.aloud()).toEqual([]);

    first.show();
    await settled();
    expect(browser.aloud()).toEqual(["1"]);
  });

  test("asks again once where its tab was shown before it gave the turn up, and once more each time it is shown", async () => {
    const { browser, first } = await twoTabs(true, { flows: false, ready: true });

    browser.look(first);
    first.show();
    await browser.pass(STILL_MS);
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    expect(browser.aloud()).toEqual(["1"]);

    await browser.pass(STILL_MS);
    expect(browser.aloud()).toEqual([]);

    await browser.pass(STILL_MS);
    expect(browser.aloud()).toEqual([]);

    first.show();
    await settled();
    expect(browser.aloud()).toEqual(["1"]);

    await browser.pass(STILL_MS);
    expect(browser.aloud()).toEqual([]);
  });

  test("stays paused as its tab is shown where its reader paused it or its data has not come", async () => {
    const paused = await twoTabs();
    const missing = await twoTabs(true, { flows: false, ready: false });

    paused.first.shown()?.pause();
    await settled();
    await missing.browser.pass(STILL_MS);

    for (const { browser, first } of [paused, missing]) {
      await browser.end();
      first.show();
      await settled();
      expect(browser.aloud()).toEqual([]);
    }
  });

  test("stays behind the page's own sound when it comes", async () => {
    const { browser, first } = await twoTabs(true, { flows: false, ready: false });

    await browser.pass(STILL_MS);
    first.at.page = true;
    first.sounds[0]?.arrive();
    await browser.end();
    expect(browser.aloud()).toEqual([]);

    first.at.page = false;
    first.desk.resume();
    await settled();
    expect(browser.aloud()).toEqual(["1"]);
  });

  test("goes on without a turn when it comes to a device muted meanwhile", async () => {
    const { browser, first } = await twoTabs(true, { flows: false, ready: false });

    await browser.pass(STILL_MS);
    first.at.muted = true;
    first.desk.followMute();
    expect(first.shown()?.phase).toBe("paused");

    first.sounds[0]?.arrive();
    await settled();

    expect(first.sounds[0]?.paused).toBe(false);
    expect(first.shown()?.phase).toBe("playing");
    expect(browser.aloud()).toEqual(["2"]);
  });
});

describe("a sound that has played all its data before its response closes", () => {
  test.each([
    ["ready again", true],
    ["nothing", false]
  ])("ends without starting over where the browser tells %s, and what waits behind it plays", async (_how, told) => {
    const { browser, first } = await oneRoom();
    const [sound] = first.sounds;

    sound?.stall();
    await browser.pass(STILL_MS + 2_000);
    expect(first.shown()).toMatchObject({ key: "briefing:1", phase: "paused" });

    sound?.complete(told);
    await browser.pass(END_READ_MS + BRIEFING_SETTLE_MS + BRIEFING_PAUSE_MS);
    expect(browser.aloud()).toEqual(["2"]);
    expect(browser.starts(1)).toBe(1);

    await browser.end();
    expect(first.shown()).toBeNull();
  });

  test("ends without starting over where it waited for a turn again meanwhile", async () => {
    const { browser, first } = await twoTabs();
    const [sound] = first.sounds;

    sound?.stall();
    first.freeze();
    first.thaw();
    await settled();
    expect(first.shown()?.phase).toBe("waiting");

    sound?.complete(false);
    await browser.end();
    await browser.pass(BRIEFING_SETTLE_MS);
    expect(first.shown()).toBeNull();
    expect(browser.starts(1)).toBe(1);
  });

  test.each([
    ["the page plays a sound of its own as the turn comes", async (browser: Browser, tab: Tab, closes: () => void) => {
      tab.at.page = true;
      await browser.end();
      closes();
      tab.at.page = false;
      tab.desk.resume();
    }],
    ["its reader presses play before the response closes", async (browser: Browser, tab: Tab, closes: () => void) => {
      tab.shown()?.play();
      await settled();
      closes();
      await browser.end();
    }],
    ["its reader presses play after the response closed", async (browser: Browser, tab: Tab, closes: () => void) => {
      closes();
      tab.shown()?.play();
      await browser.end();
    }],
    ["the device is muted", async (_browser: Browser, tab: Tab, closes: () => void) => {
      closes();
      tab.at.muted = true;
      tab.desk.followMute();
    }],
    ["a live talk begins in its tab", async (_browser: Browser, tab: Tab, closes: () => void) => {
      closes();
      tab.at.talking = true;
      tab.desk.followMute();
    }]
  ])("ends without starting over where it waits behind another tab and %s", async (_what, happens) => {
    const { browser, first } = await twoTabs();
    const [sound] = first.sounds;

    sound?.stall();
    first.freeze();
    first.thaw();
    await settled();
    expect(first.shown()?.phase).toBe("waiting");

    await happens(browser, first, () => sound?.complete(false));
    await settled();
    await browser.pass(BRIEFING_SETTLE_MS);
    expect(browser.starts(1)).toBe(1);
    expect(first.shown()).toBeNull();
  });

  test("plays again where its reader presses play once it has ended", async () => {
    const { browser, first } = await twoTabs();

    first.sounds[0]?.end();
    first.shown()?.play();
    await browser.pass(BRIEFING_PAUSE_MS);
    await browser.end();

    expect(browser.aloud()).toEqual(["1"]);
    expect(browser.starts(1)).toBe(2);
  });
});

describe("a briefing with nothing before it", () => {
  test("reads as loading, not as waiting its turn, until its sound comes", async () => {
    const browser = standInBrowser();
    const tab = browser.open();

    tab.at.coming = { flows: false, ready: false };
    await browser.tell(1, 1);
    await browser.pass(4_000);
    expect(tab.shown()?.phase).toBe("loading");

    tab.sounds[0]?.arrive();
    await settled();
    expect(tab.shown()?.phase).toBe("playing");
  });
});

describe("a tab that freezes", () => {
  test("comes after a hidden one that never sounded", async () => {
    const { browser, first } = await oneRoom();
    const second = browser.open();

    browser.look(first);
    first.freeze();
    await browser.pass(CLAIM_MS);

    expect(second.desk.playing()).toBe("briefing:2");
    expect(browser.aloud()).toEqual(["2"]);
  });

  test("lets another tab play, and plays on in its turn once it thaws", async () => {
    const { browser, first } = await twoTabs();

    first.freeze();
    await settled();
    expect(browser.aloud()).toEqual(["2"]);

    first.thaw();
    await settled();
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    expect(browser.aloud()).toEqual(["1"]);
    expect(first.shown()?.phase).toBe("playing");
  });

  test("has what it waited to play heard in another tab, once", async () => {
    const { browser, first, second } = await twoTabs();

    second.freeze();
    await browser.pass(CLAIM_MS);
    expect(first.desk.queued()).toEqual(["briefing:2"]);

    second.thaw();
    await browser.end();
    expect(browser.aloud()).toEqual(["2"]);
    expect(first.sounds).toHaveLength(2);

    await browser.end();
    expect(browser.aloud()).toEqual([]);
    expect(browser.starts(2)).toBe(1);
  });

  test("gives back at once the turn it kept for the breath", async () => {
    const { browser, first } = await twoTabs();

    first.sounds[0]?.end();
    await settled();
    first.freeze();
    await settled();

    expect(browser.aloud()).toEqual(["2"]);
  });

  test.each([
    ["first", ([first, second]: Tab[]) => [first, second]],
    ["last", ([first, second]: Tab[]) => [second, first]]
  ])("loses nothing and doubles nothing where every tab freezes and it thaws %s", async (_when, order) => {
    const { browser, first } = await oneRoom();
    const second = browser.open();

    await browser.tell(3, 1);
    first.freeze();
    await browser.pass(100);
    second.freeze();
    await browser.pass(60_000);
    expect(browser.aloud()).toEqual([]);

    for (const tab of order([first, second])) {
      tab?.thaw();
      await browser.pass(50);
    }

    await browser.pass(2 * CLAIM_MS + BRIEFING_PAUSE_MS);

    const heard: string[][] = [];

    for (let ends = 0; ends < 4; ends += 1) {
      heard.push(browser.aloud());
      await browser.end();
    }

    expect(heard).toEqual([["1"], ["2"], ["3"], []]);
    expect([2, 3].map(browser.starts)).toEqual([1, 1]);
  });

  test("leaves what is being claimed to the tabs awake", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    for (const { desk } of [first, second]) void desk.hear(heardOf(1, 1));
    await browser.pass(100);
    first.freeze();
    await browser.pass(CLAIM_MS);
    expect(second.sounds.map((sound) => sound.started)).toEqual([1]);

    first.thaw();
    await browser.pass(2 * CLAIM_MS);
    expect(first.sounds).toEqual([]);
  });

  test("claims anew once it thaws what no other tab took", async () => {
    const browser = standInBrowser();
    const tab = browser.open();

    void tab.desk.hear(heardOf(1, 1));
    await browser.pass(100);
    tab.freeze();
    await browser.pass(60_000);
    tab.thaw();
    await browser.pass(2 * CLAIM_MS);

    expect(browser.aloud()).toEqual(["1"]);
  });

  test("stands in no other tab's way where that one hears of the briefing later", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    void first.desk.hear(heardOf(1, 1));
    await browser.pass(100);
    first.freeze();
    void second.desk.hear(heardOf(1, 1));
    await browser.pass(CLAIM_MS);

    expect(second.sounds.map((sound) => sound.started)).toEqual([1]);
  });

  test("gives up its place in the line for the turn, and takes one again once it thaws", async () => {
    const { browser, first } = await twoTabs();

    first.shown()?.pause();
    await settled();
    first.shown()?.play();
    await settled();

    const third = browser.open();

    browser.look(third);
    await browser.tell(3, 3);
    first.freeze();
    await browser.end();
    expect(browser.aloud()).toEqual(["3"]);

    first.thaw();
    await browser.end();
    expect(browser.aloud()).toEqual(["1"]);
  });

  test.each([
    ["offered as it froze", "2", async ({ browser, second }: Awaited<ReturnType<typeof twoTabs>>) => {
      second.freeze();
      await browser.pass(CLAIM_MS);
    }],
    ["was still claiming", "3", async ({ browser, first, second }: Awaited<ReturnType<typeof twoTabs>>) => {
      second.shown()?.stop();
      for (const { desk } of [first, second]) void desk.hear(heardOf(3, 3));
      await browser.pass(100);
      second.freeze();
      await browser.pass(CLAIM_MS);
    }]
  ])("plays nothing again of what it %s and another tab played, though it thaws a day later having missed every word", async (_what, id, freezes) => {
    const tabs = await twoTabs();
    const { browser, second } = tabs;

    second.at.deaf = true;
    await freezes(tabs);
    await browser.end();
    expect(browser.aloud()).toEqual([id]);

    await browser.end();
    await browser.pass(24 * 60 * 60_000);
    second.thaw();
    await browser.pass(2 * CLAIM_MS + BRIEFING_PAUSE_MS);

    expect(second.shown()).toBeNull();
    expect(browser.aloud()).toEqual([]);
  });

  test("takes what waits behind a paused one in another tab once it thaws with nothing playing", async () => {
    const { browser, first } = await oneRoom();
    const second = browser.open();

    second.at.deaf = true;
    second.freeze();
    first.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);
    expect(first.queued()).toEqual(["briefing:2"]);

    second.thaw();
    await browser.pass(CLAIM_MS);
    expect(browser.aloud()).toEqual(["2"]);
    expect(first.queued()).toEqual([]);
  });

  test("leaves one the reader paused where it stands", async () => {
    const { browser, first } = await oneRoom();

    first.shown()?.pause();
    await settled();
    first.freeze();
    first.thaw();
    await settled();

    expect(browser.aloud()).toEqual([]);
    expect(first.shown()?.phase).toBe("paused");
  });
});

// A line of a live talk held on another device, heard by one tab alone.
function sayLine(tab: Tab, id: number): void {
  tab.at.talk = true;
  void tab.desk.hear({ ...heardOf(id, 9), speech: true });
}

interface Line {
  browser: Browser;
  tab: Tab;
  sound: TabSound;
  other: Tab;
}

// A line of a live talk given its turn just now, its data coming or not, and another tab with nothing.
async function lineAlone(comes: boolean): Promise<Line> {
  const browser = standInBrowser();
  const tab = browser.open();
  const other = browser.open();

  tab.at.coming = { flows: comes, ready: comes };
  sayLine(tab, 7);
  await browser.pass(CLAIM_MS);

  const [sound] = tab.sounds;

  if (sound === undefined) throw new Error("the line has no sound");

  return { browser, tab, sound, other };
}

describe("a live talk's line", () => {
  test("is dropped once it has waited a while for another tab's voice", async () => {
    const { browser, second } = await twoTabs();

    second.shown()?.stop();
    sayLine(second, 7);
    await browser.pass(CLAIM_MS + TALK_WAIT_MS - 1);
    expect(second.desk.playing()).toBe("briefing:7");

    await browser.pass(1);
    expect(second.desk.playing()).toBeNull();

    await browser.end();
    expect(browser.aloud()).toEqual([]);
  });

  test("plays where its turn comes before that", async () => {
    const { browser, second } = await twoTabs();

    second.shown()?.stop();
    sayLine(second, 7);
    await browser.pass(CLAIM_MS + TALK_WAIT_MS - BRIEFING_PAUSE_MS - 1);
    await browser.end();

    expect(browser.aloud()).toEqual(["7"]);
  });

  test("is dropped alone where it stands behind a briefing that waits", async () => {
    const { browser, second } = await twoTabs();

    sayLine(second, 7);
    await browser.pass(CLAIM_MS);
    expect(second.desk.queued()).toEqual(["briefing:7"]);

    await browser.pass(TALK_WAIT_MS);
    expect(second.desk.queued()).toEqual([]);
    expect(second.desk.playing()).toBe("briefing:2");
  });

  test("waits out its own tab's voice however long, and then another tab's only a while", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    sayLine(second, 7);
    sayLine(second, 8);
    sayLine(second, 9);
    await browser.pass(CLAIM_MS + 5_000);
    second.sounds[0]?.end();
    await settled();
    await browser.pass(BRIEFING_PAUSE_MS);
    expect(browser.aloud()).toEqual(["8"]);

    void first.desk.hear(heardOf(1, 1));
    await browser.pass(CLAIM_MS);
    second.sounds[1]?.end();
    await settled();
    await browser.pass(BRIEFING_PAUSE_MS + TALK_WAIT_MS - 1);
    expect(browser.aloud()).toEqual(["1"]);
    expect(second.desk.playing()).toBe("briefing:9");

    await browser.pass(1);
    expect(second.desk.playing()).toBeNull();
  });

  test("waits as long as any for another tab's voice where it begins to wait a while after it came", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    sayLine(second, 7);
    await browser.pass(CLAIM_MS);
    sayLine(second, 8);
    void first.desk.hear(heardOf(1, 1));
    await browser.pass(CLAIM_MS + 1_000);
    second.sounds[0]?.end();
    await settled();
    await browser.pass(BRIEFING_PAUSE_MS + TALK_WAIT_MS - 1);
    expect(browser.aloud()).toEqual(["1"]);
    expect(second.desk.playing()).toBe("briefing:8");

    await browser.pass(1);
    expect(second.desk.playing()).toBeNull();
  });

  test.each([
    ["comes late", false, async ({ browser }: Line) => browser.pass(8_000)],
    ["stands still before it starts", false, async ({ browser, sound }: Line) => {
      await browser.pass(1_000);
      sound.trickle();
      await browser.pass(7_000);
    }],
    ["stops midway", true, async ({ browser, sound }: Line) => {
      await browser.pass(9_000);
      sound.stall();
      await browser.pass(STILL_MS + 1_000);
    }],
    ["is frozen with its tab midway", true, async ({ browser, tab }: Line) => {
      await browser.pass(2_000);
      tab.freeze();
      await browser.pass(60_000);
      expect(browser.aloud()).toEqual([]);
      tab.thaw();
    }]
  ])("plays to its end where it %s", async (_how, comes, meets) => {
    const line = await lineAlone(comes);
    const { browser, tab, sound } = line;

    await meets(line);
    expect(tab.desk.playing()).toBe("briefing:7");

    sound.arrive();
    await settled();
    expect(browser.aloud()).toEqual(["7"]);

    await browser.pass(TALK_AWAY_MS);
    expect(browser.aloud()).toEqual(["7"]);

    await browser.end();
    expect(tab.desk.playing()).toBeNull();
  });

  test("that gave its turn up is dropped once it has waited a while for another tab's voice again", async () => {
    const { browser, tab, sound, other } = await lineAlone(false);

    void other.desk.hear(heardOf(1, 1));
    await browser.pass(8_000);
    expect(browser.aloud()).toEqual(["1"]);

    sound.arrive();
    await settled();
    await browser.pass(TALK_WAIT_MS - 1);
    expect(tab.desk.playing()).toBe("briefing:7");

    await browser.pass(1);
    expect(tab.desk.playing()).toBeNull();
    expect(browser.aloud()).toEqual(["1"]);
  });

  test("that stayed away before its tab froze plays on where it comes back to that tab", async () => {
    const { browser, tab, other } = await lineAlone(false);

    other.leave();
    await browser.pass(STILL_MS + 1_000);
    tab.at.coming = { flows: true, ready: true };
    tab.freeze();
    await browser.pass(1_000);
    tab.thaw();
    await browser.pass(2 * CLAIM_MS + BRIEFING_PAUSE_MS);
    expect(browser.aloud()).toEqual(["7"]);

    await browser.pass(TALK_AWAY_MS);
    expect(browser.aloud()).toEqual(["7"]);
  });

  test("that never comes holds up neither another tab nor, for long, the next line of its own", async () => {
    const { browser, tab, other } = await lineAlone(false);

    tab.at.coming = { flows: true, ready: true };
    sayLine(tab, 8);
    void other.desk.hear(heardOf(1, 1));
    await browser.pass(STILL_MS);
    expect(browser.aloud()).toEqual(["1"]);

    await browser.end();
    await browser.pass(TALK_AWAY_MS - BRIEFING_SETTLE_MS - BRIEFING_PAUSE_MS - 1);
    expect(tab.desk.playing()).toBe("briefing:7");
    expect(tab.desk.queued()).toEqual(["briefing:8"]);

    await browser.pass(1 + BRIEFING_PAUSE_MS);
    expect(browser.aloud()).toEqual(["8"]);
  });
});

describe("the trial voice", () => {
  test("shows that it waits while another tab plays, and plays in its turn", async () => {
    const browser = standInBrowser();

    browser.open();
    await browser.tell(1, 1);

    const second = browser.open();

    second.desk.trial("trial", "/settings");
    expect(second.shown()).toMatchObject({ key: BRIEFING_TRIAL_KEY, phase: "waiting" });

    await browser.end();
    expect(browser.aloud()).toEqual(["trial"]);
    expect(second.shown()?.phase).toBe("playing");
  });

  test("is told as waiting behind its own tab's briefing, and is taken out alone", async () => {
    const { browser, first } = await oneRoom();

    first.desk.trial("trial", "/settings");
    expect(first.queued()).toEqual(["briefing:2", BRIEFING_TRIAL_KEY]);

    first.desk.dropTrial();
    expect(first.queued()).toEqual(["briefing:2"]);
    expect(browser.aloud()).toEqual(["1"]);

    await browser.end();
    expect(first.queued()).toEqual([]);
  });

  test("plays by the press that asked for it, though its turn comes later", async () => {
    const { browser, second } = await twoTabs();

    second.shown()?.stop();
    Object.assign(second.at, { needsPress: true, pressing: true });
    second.desk.trial("trial", "/settings");
    second.at.pressing = false;
    await browser.end();

    expect(browser.aloud()).toEqual(["trial"]);
  });
});

describe("a tab that closes", () => {
  test("leaves what is being claimed to the others", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    for (const { desk } of [first, second]) void desk.hear(heardOf(1, 1));
    await browser.pass(100);
    first.leave();
    await browser.pass(CLAIM_MS);

    expect(browser.aloud()).toEqual(["1"]);
    expect(first.sounds).toEqual([]);
    expect(second.sounds).toHaveLength(1);
  });

  test("starts nothing it had claimed while it still asked about the live talk", async () => {
    const browser = standInBrowser();
    const tab = browser.open();

    tab.at.answersIn = 1_000;
    sayLine(tab, 7);
    await browser.pass(CLAIM_MS + 100);
    tab.leave();
    await browser.pass(1_000);

    expect(tab.sounds).toEqual([]);
  });

  test("hands on what nobody has heard, once and in order, and not the one it was playing", async () => {
    const { browser, first, second } = await twoTabs();

    await browser.tell(3, 1);
    await browser.tell(4, 1);
    first.leave();
    await settled();
    await browser.pass(BRIEFING_PAUSE_MS);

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
    await browser.pass(CLAIM_MS);

    expect(first.desk.queued()).toEqual(["briefing:2"]);
  });

  test.each([
    ["hands on", "briefing:2", () => undefined],
    ["hands on nothing, once listening is stopped, of", undefined, (tab: Tab) => tab.shown()?.stop()]
  ])("%s what has grown old while the others still leave it to that tab", async (_how, left, before) => {
    const { browser, first } = await oneRoom();

    await browser.pass(BRIEFING_SHOWN_MS);

    const second = browser.open();

    first.shown()?.pause();
    await settled();
    await browser.pass(100);
    before(first);
    first.leave();
    await browser.pass(CLAIM_MS);

    expect(browser.aloud()).toEqual([]);
    expect(second.shown()?.key).toBe(left);
  });

  test("is heard only in words that read as briefings", () => {
    const heard = heardOf(1, 1);

    expect(offerOf({ offer: "tab-0:1", left: [heard, { ...heard, id: "1" }, null] })).toEqual({ offer: "tab-0:1", left: [heard], stays: false });
    expect(offerOf({ offer: "tab-0:1", left: [], stays: true })).toEqual({ offer: "tab-0:1", left: [], stays: true });
    expect(offerOf([heard])).toBeNull();
  });
});

// A tab holding briefing 2 of room 1, which waited longer than a briefing is shown in a tab that has closed.
async function oldOne(of: (tab: Tab) => void = () => undefined) {
  const { browser, first } = await oneRoom();

  await browser.pass(BRIEFING_SHOWN_MS);

  const tab = browser.open();

  of(tab);
  first.leave();
  await browser.pass(BRIEFING_PAUSE_MS);

  return { browser, tab };
}

describe("an old briefing a closed tab left", () => {
  test("stands paused, and plays once it is pressed", async () => {
    const { browser, tab } = await oldOne();

    expect(browser.aloud()).toEqual([]);
    expect(tab.shown()).toMatchObject({ key: "briefing:2", phase: "paused" });

    tab.shown()?.play();
    await settled();
    expect(browser.aloud()).toEqual(["2"]);

    await browser.tell(3, 1);
    expect(browser.aloud()).toEqual(["2"]);

    await browser.end();
    expect(browser.aloud()).toEqual(["3"]);
  });

  test("makes way at once for a new one, and stands again after it, still paused", async () => {
    const { browser, tab } = await oldOne();

    await browser.tell(3, 3);
    expect(browser.aloud()).toEqual(["3"]);
    expect(tab.queued()).toEqual(["briefing:2"]);

    await browser.tell(4, 4);
    expect(tab.queued()).toEqual(["briefing:4", "briefing:2"]);

    await browser.end();
    await browser.end();
    expect(browser.aloud()).toEqual([]);
    expect(tab.shown()).toMatchObject({ key: "briefing:2", phase: "paused" });
    expect(browser.starts(2)).toBe(0);
  });

  test("keeps its room for no new one, which comes to the tab looked at", async () => {
    const { browser, tab } = await oldOne();
    const looked = browser.open();

    browser.look(looked);
    await browser.tell(3, 1);

    expect(looked.desk.playing()).toBe("briefing:3");
    expect(tab.desk.playing()).toBe("briefing:2");
  });

  test("stays paused where its tab freezes and it comes back", async () => {
    const { browser, tab } = await oldOne();

    tab.freeze();
    await browser.pass(60_000);
    tab.thaw();
    await browser.pass(2 * CLAIM_MS + BRIEFING_PAUSE_MS);

    expect(browser.aloud()).toEqual([]);
    expect(tab.shown()).toMatchObject({ key: "briefing:2", phase: "paused" });
  });

  test("goes by without a sound on a muted device", async () => {
    const { tab } = await oldOne((opened) => (opened.at.muted = true));

    expect(tab.sounds.map((sound) => [sound.id, sound.muted, sound.paused])).toEqual([["2", true, false]]);
  });

  test("stands paused through a live talk of its tab, also where its place comes up in it, and is there afterwards", async () => {
    const { browser, tab } = await oldOne((opened) => (opened.at.talking = true));

    expect(tab.shown()).toMatchObject({ key: "briefing:2", phase: "paused" });

    await browser.tell(3, 3);
    expect(tab.sounds.at(-1)).toMatchObject({ id: "3", muted: true, paused: false });
    tab.sounds.at(-1)?.end();
    await settled();
    await browser.pass(BRIEFING_SETTLE_MS + BRIEFING_PAUSE_MS);
    expect(tab.shown()).toMatchObject({ key: "briefing:2", phase: "paused" });

    tab.at.talking = false;
    tab.desk.followMute();
    await settled();
    expect(browser.starts(2)).toBe(0);
    expect(tab.shown()).toMatchObject({ key: "briefing:2", phase: "paused" });

    tab.shown()?.play();
    await settled();
    expect(browser.aloud()).toEqual(["2"]);
  });

  test("leaves its tab free for a new one another tab has waiting, which plays ahead of it as the tab is shown", async () => {
    const { browser, tab } = await oldOne();
    const other = browser.open();

    browser.look(other);
    await browser.tell(3, 3);
    await browser.tell(4, 3);
    other.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);
    expect(other.queued()).toEqual(["briefing:4"]);

    browser.look(tab);
    tab.show();
    await browser.pass(CLAIM_MS);
    expect(browser.aloud()).toEqual(["4"]);
    expect(tab.queued()).toEqual(["briefing:2"]);
  });

  test("does not leave its tab free while a live talk is on there, so what another tab has waiting stays until after it", async () => {
    const { browser, tab } = await oldOne();
    const other = browser.open();

    browser.look(other);
    await browser.tell(3, 3);
    await browser.tell(4, 3);
    other.shown()?.pause();
    await settled();
    await browser.pass(CLAIM_MS);

    browser.look(tab);
    tab.at.talking = true;
    tab.show();
    await browser.pass(CLAIM_MS);
    expect(other.queued()).toEqual(["briefing:4"]);

    tab.at.talking = false;
    tab.show();
    await browser.pass(CLAIM_MS);
    expect(browser.aloud()).toEqual(["4"]);
  });

  test("is dropped where it is a live talk's line, which has no player to stand in", async () => {
    const { browser, first } = await oneRoom();

    sayLine(first, 7);
    await browser.pass(BRIEFING_SHOWN_MS);
    first.desk.silence({ chatId: 1, at: NOW });

    const second = browser.open();

    second.at.talk = true;
    first.leave();
    await browser.pass(CLAIM_MS + BRIEFING_PAUSE_MS);
    expect(second.sounds).toEqual([]);
  });
});

describe("the log of what the browser has played", () => {
  test("keeps a briefing seven days", () => {
    const raw = JSON.stringify({ kept: NOW - HEARD_KEPT_MS, gone: NOW - HEARD_KEPT_MS - 1 });

    expect(keptHeard(raw, NOW)).toEqual({ kept: NOW - HEARD_KEPT_MS });
  });

  test("keeps the newest where there are too many", () => {
    const all = Array.from({ length: HEARD_KEPT + 1 }, (_, age) => [`briefing:${age}`, NOW - age] as const);
    const kept = keptHeard(JSON.stringify(Object.fromEntries(all)), NOW);

    expect(kept).toEqual(Object.fromEntries(all.slice(0, HEARD_KEPT)));
  });
});

describe("a muted device", () => {
  test("plays its briefing silently without waiting, and one unmuted under another tab's voice waits", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    await browser.tell(1, 1);
    second.at.muted = true;
    browser.look(second);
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
  test("keeps no room for the briefing behind it", async () => {
    const browser = standInBrowser();
    const first = browser.open();
    const second = browser.open();

    first.at.page = true;
    await browser.tell(1, 1);
    expect(first.shown()?.phase).toBe("paused");

    browser.look(second);
    await browser.tell(2, 1);
    expect(browser.aloud()).toEqual(["2"]);
  });

  test("holds back a briefing whose turn has come, which keeps no turn meanwhile", async () => {
    const { browser, second } = await twoTabs();
    const third = browser.open();

    browser.look(third);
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
