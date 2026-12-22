import { describe, expect, test } from "bun:test";

import { LIVE_JUDGE_SAMPLES } from "../../../apps/web/app/domain/live-talk";
import { TurnEnds } from "../../../apps/web/app/domain/live-turn-end";

import type { TurnWaits } from "../../../apps/web/app/domain/live-turn-end";

import type { SpokenTurn } from "../../../apps/web/app/domain/live-talk";

// When a live talk's turn is over (docs/web.md, 「Live talk」), with the judge, the clock and the timers standing in.

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 10; turn++) await Promise.resolve();
};

function ends(waits?: TurnWaits) {
  let clock = 0;
  let timers: { at: number; run: () => void }[] = [];
  const sent: { samples: number; spoken: SpokenTurn; at: number }[] = [];
  const asked: { samples: number; signal: AbortSignal; answer: PromiseWithResolvers<boolean> }[] = [];
  const one = new TurnEnds({
    waits,
    judge: (sound, signal) => {
      const answer = Promise.withResolvers<boolean>();

      asked.push({ samples: sound.length, signal, answer });

      return answer.promise;
    },
    send: (sound, spoken) => sent.push({ samples: sound.length, spoken, at: clock }),
    now: () => clock,
    after: (ms, run) => {
      const timer = { at: clock + ms, run };

      timers.push(timer);

      return () => void (timers = timers.filter((held) => held !== timer));
    }
  });

  return {
    one,
    sent,
    asked,
    /** A pause 300 ms old, after speech of `speechMs` and `samples`. */
    pause(samples = 100, speechMs = 700) {
      one.ended(new Float32Array(samples), clock - 300, speechMs);
    },
    async pass(ms: number) {
      const until = clock + ms;

      for (;;) {
        await settle();

        const due = timers.filter((held) => held.at <= until).sort((a, b) => a.at - b.at)[0];

        if (due === undefined) break;

        timers = timers.filter((held) => held !== due);
        clock = due.at;
        due.run();
      }

      clock = until;
      await settle();
    },
    async answer(done: boolean) {
      asked.at(-1)!.answer.resolve(done);
      await settle();
    }
  };
}

describe("the end of a turn", () => {
  test("goes at once where the judge finds it finished", async () => {
    const t = ends();

    t.pause();
    await t.pass(80);
    await t.answer(true);

    expect(t.sent).toEqual([{ samples: 100, spoken: { silentMs: 380, speechMs: 700, judgeMs: 80 }, at: 80 }]);
  });

  test("waits out the long silence where the judge finds it unfinished", async () => {
    const t = ends();

    t.pause();
    await t.pass(80);
    await t.answer(false);
    await t.pass(1_619);
    expect(t.sent).toEqual([]);

    await t.pass(1);
    expect(t.sent.map((one) => one.spoken)).toEqual([{ silentMs: 2_000, speechMs: 700, judgeMs: 80 }]);
  });

  test("goes at the plain silence where the judge fails or is late, and lets the question go", async () => {
    for (const fails of [true, false]) {
      const t = ends();

      t.pause();
      if (fails) t.asked[0]!.answer.reject(new Error("no judge"));
      await t.pass(299);
      expect(t.sent).toEqual([]);

      await t.pass(1);
      expect(t.sent.map((one) => one.spoken)).toEqual([{ silentMs: 600, speechMs: 700, judgeMs: null }]);
      expect(t.asked[0]!.signal.aborted).toBe(true);
      await t.answer(true);
      expect(t.sent).toHaveLength(1);
    }
  });

  test("keeps what was said when the speech goes on, and judges the last eight seconds of the whole", async () => {
    const t = ends();

    t.pause(LIVE_JUDGE_SAMPLES);
    t.one.spoke();
    expect(t.asked[0]!.signal.aborted).toBe(true);
    await t.pass(5_000);
    expect(t.sent).toEqual([]);

    t.pause(100, 200);
    expect(t.asked[1]!.samples).toBe(LIVE_JUDGE_SAMPLES);
    await t.answer(true);
    expect(t.sent.map((one) => [one.samples, one.spoken.speechMs])).toEqual([[LIVE_JUDGE_SAMPLES + 100, 900]]);
  });

  test("goes on waiting by the first clock after a sound that was no speech", async () => {
    const t = ends();

    expect(t.one.misfire()).toBe(false);
    t.pause();
    await t.answer(false);
    await t.pass(500);
    t.one.spoke();
    await t.pass(200);
    expect(t.one.misfire()).toBe(true);
    await t.pass(999);
    expect(t.sent).toEqual([]);

    await t.pass(1);
    expect(t.sent.map((one) => one.spoken.silentMs)).toEqual([2_000]);
  });

  test("waits out a supervisor's longer waits, a finished turn and an unjudged one alike", async () => {
    for (const [verdict, silentMs] of [[true, 900], [null, 900], [false, 3_000]] as const) {
      const t = ends({ silenceMs: 900, patienceMs: 3_000 });

      t.pause();
      if (verdict !== null) await t.answer(verdict);
      await t.pass(silentMs - 301);
      expect(t.sent).toEqual([]);

      await t.pass(1);
      expect(t.sent.map((one) => one.spoken.silentMs)).toEqual([silentMs]);
    }
  });

  test("keeps a finished turn's longer wait after a sound that was no speech", async () => {
    const t = ends({ silenceMs: 900, patienceMs: 3_000 });

    t.pause();
    await t.answer(true);
    t.one.spoke();
    expect(t.one.misfire()).toBe(true);
    await t.pass(599);
    expect(t.sent).toEqual([]);

    await t.pass(1);
    expect(t.sent).toHaveLength(1);
  });

  test("gives an unfinished turn no longer than a shortened wait", async () => {
    const t = ends({ silenceMs: 300, patienceMs: 600 });

    t.pause();
    await t.answer(false);
    await t.pass(299);
    expect(t.sent).toEqual([]);

    await t.pass(1);
    expect(t.sent.map((one) => one.spoken.silentMs)).toEqual([600]);
  });

  test("closed, sends nothing more", async () => {
    const t = ends();

    t.pause();
    t.one.close();
    await t.pass(5_000);

    expect(t.sent).toEqual([]);
  });
});
