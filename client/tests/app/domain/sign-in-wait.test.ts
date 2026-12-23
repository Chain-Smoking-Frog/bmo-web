import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ref } from "vue";

import { SIGN_IN_ASK_AGAIN_MS, SIGN_IN_WAIT_MS, startWhenReady } from "../../../apps/web/app/domain/sign-in-wait";

// A sign-in's start while the reader's server space is still being prepared (docs/web.md, 「Settings」, the supply
// section), on a clock the test moves.

const PREPARING = { data: { data: { code: "node-not-ready" } } };

const clock = globalThis.setTimeout;
let now = 0;
let waits: { ms: number; wake: () => void }[] = [];
let dates: { mockRestore: () => void } | null = null;

beforeEach(() => {
  now = 0;
  waits = [];
  dates = spyOn(Date, "now").mockImplementation(() => now);
  Object.assign(globalThis, {
    setTimeout: (wake: () => void, ms: number) => {
      waits.push({ ms, wake });
    }
  });
});

afterEach(() => {
  dates?.mockRestore();
  Object.assign(globalThis, { setTimeout: clock });
});

const flushed = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
};

/** The clock moved to the end of the wait standing, and what follows run. */
async function waited(): Promise<number> {
  const wait = waits.shift()!;

  now += wait.ms;
  wait.wake();
  await flushed();

  return wait.ms;
}

/** A start refused until `ready` says otherwise, and how its promise ended. */
function begun(standing?: () => boolean) {
  const run = { asks: 0, ready: false, waiting: ref(false), ended: null as unknown };

  void startWhenReady(
    async () => {
      run.asks += 1;
      if (!run.ready) throw PREPARING;

      return "signed";
    },
    run.waiting,
    standing
  ).then(
    (answer) => (run.ended = answer),
    (error) => (run.ended = error)
  );

  return run;
}

describe("a sign-in's start while the space is prepared", () => {
  test("is asked again every five seconds until it answers", async () => {
    const run = begun();

    await flushed();
    expect([run.asks, run.waiting.value]).toEqual([1, true]);
    expect(await waited()).toBe(5_000);
    run.ready = true;
    await waited();

    expect([run.asks, run.ended, run.waiting.value]).toEqual([3, "signed", false]);
    expect(SIGN_IN_ASK_AGAIN_MS).toBe(5_000);
  });

  test("ends with the refusal after ten minutes", async () => {
    const run = begun();

    await flushed();
    while (waits.length > 0) await waited();

    expect([now, run.ended, run.waiting.value]).toEqual([10 * 60_000, PREPARING, false]);
    expect(SIGN_IN_WAIT_MS).toBe(10 * 60_000);
  });

  test("stops asking once the screen stops waiting", async () => {
    let open = true;
    const run = begun(() => open);

    await flushed();
    open = false;
    await waited();

    expect([run.asks, run.ended, run.waiting.value, waits.length]).toEqual([1, PREPARING, false, 0]);
  });
});
