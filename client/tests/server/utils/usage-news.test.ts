import { describe, expect, test } from "bun:test";

import { spaced, tellsUsage } from "../../../apps/web/server/utils/usage-news";

// The word that remaining usage was read anew (docs/web.md, 「Usage in the title bar」), on a clock the test turns.

function spoken() {
  let said = 0;
  const due: (() => void)[] = [];
  const word = spaced(() => { said += 1; }, 3_000, (run) => {
    due.push(run);

    return () => { due.length = 0; };
  });

  return { word, said: () => said, spanEnds: () => due.shift()?.() };
}

describe("news of stored readings", () => {
  test("is said at once, and what follows within the span once as it ends", () => {
    const { word, said, spanEnds } = spoken();

    word.say();
    expect(said()).toBe(1);

    word.say();
    word.say();
    expect(said()).toBe(1);

    spanEnds();
    expect(said()).toBe(2);

    word.say();
    expect(said()).toBe(2);

    spanEnds();
    expect(said()).toBe(3);
  });

  test("is said at once again after a quiet span, which itself says nothing", () => {
    const { word, said, spanEnds } = spoken();

    word.say();
    spanEnds();
    expect(said()).toBe(1);

    word.say();
    expect(said()).toBe(2);
  });

  test("is said no more once it is stopped", () => {
    const { word, said, spanEnds } = spoken();

    word.say();
    word.say();
    word.stop();
    spanEnds();
    word.say();

    expect(said()).toBe(1);
  });

  test("is a usage event alone, not the stream's own notices or a read that completed none", () => {
    expect(tellsUsage([{ name: "stopping", data: "{}" }, { name: "usage.changed", data: "{}" }])).toBe(true);
    expect(tellsUsage([{ name: "stopping", data: "{}" }])).toBe(false);
    expect(tellsUsage([])).toBe(false);
  });
});
