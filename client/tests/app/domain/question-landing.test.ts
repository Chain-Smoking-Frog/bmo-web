import { describe, expect, test } from "bun:test";

import { foldedPill, QUESTION_AWAIT_MS, QuestionLanding, writtenIn } from "../../../apps/web/app/domain/question-landing";
import { useDocument } from "../component-mount";

import type { LandingNotice } from "../../../apps/web/app/domain/question-landing";
import type { JobQuestion, QuestionReading } from "../../../apps/web/shared/types";

// Where an address naming a question leads (docs/web.md, 「The questions window」).

function question(id: number): JobQuestion {
  return {
    id,
    todoId: 12,
    asker: "agent-a",
    answerer: null,
    question: "Which way?",
    options: ["first", "second"],
    recommended: 0,
    recommendation: null,
    why: "",
    askedAt: 0,
    dueAt: null,
    chosen: 0,
    answer: null,
    pausedLeft: null,
    settledAt: 60,
    settledBy: "recommendation"
  };
}

const WAITING: QuestionReading = { state: "waiting", question: question(7) };
const GONE: QuestionReading = { state: "gone", question: null };

function bench(read: (id: number) => Promise<QuestionReading>, waiting: number[] = []) {
  const at = { now: 0, waiting, landed: [] as number[], notices: [] as (LandingNotice | null)[] };
  const landing = new QuestionLanding({
    reload: async () => {},
    waits: (id) => at.waiting.includes(id),
    read,
    land: (id) => at.landed.push(id),
    notice: (notice) => at.notices.push(notice),
    now: () => at.now
  });

  return { at, landing };
}

describe("an address naming a question", () => {
  test("opens the card of one that waits", async () => {
    const { at, landing } = bench(async () => GONE, [7]);

    await landing.reach(7);
    expect(at.landed).toEqual([7]);
    expect(at.notices).toEqual([null]);
  });

  test("says what one was settled on, that one is gone, and that one could not be read", async () => {
    const away = new Error("the job service is away");
    const { at, landing } = bench(async (id) => {
      if (id === 9) throw away;

      return id === 7 ? { state: "settled", question: question(7) } : GONE;
    });

    for (const id of [7, 8, 9]) await landing.reach(id);
    expect(at.notices).toEqual([{ kind: "settled", question: question(7) }, { kind: "gone" }, { kind: "failed", error: away }]);
    expect(at.landed).toEqual([]);
  });

  test("lands on one that waits as its card arrives, once", async () => {
    const { at, landing } = bench(async () => WAITING);

    await landing.reach(7);
    landing.moved();
    expect(at.landed).toEqual([]);

    at.now = QUESTION_AWAIT_MS;
    at.waiting = [7];
    landing.moved();
    landing.moved();
    expect(at.landed).toEqual([7]);
  });

  test("forgets one whose card came too late", async () => {
    const { at, landing } = bench(async () => WAITING);

    await landing.reach(7);
    at.now = QUESTION_AWAIT_MS + 1;
    at.waiting = [7];
    landing.moved();
    expect(at.landed).toEqual([]);
  });

  test("gives way to one pressed later, whose answer an earlier one arriving late does not replace", async () => {
    const first = Promise.withResolvers<QuestionReading>();
    const { at, landing } = bench((id) => (id === 7 ? first.promise : Promise.resolve(GONE)));
    const earlier = landing.reach(7);

    await landing.reach(8);
    first.resolve({ state: "settled", question: question(7) });
    await earlier;
    expect(at.notices).toEqual([{ kind: "gone" }]);
  });
});

test("the folded window counts the questions waiting, and with none names itself without a number", () => {
  expect(foldedPill(2)).toEqual({ count: 2, name: "question.aria.window_open" });
  expect(foldedPill(0)).toEqual({ count: null, name: "question.aria.window_open_none" });
});

describe("where the reader writes", () => {
  useDocument();

  test("keeps the focus, and anything else gives it to the card", () => {
    document.body.innerHTML = `
      <input data-writes><textarea data-writes></textarea><select data-writes></select>
      <div contenteditable="true" data-writes><p data-writes></p></div>
      <button></button><div contenteditable="false"></div>`;

    const kept = [...document.body.querySelectorAll("*")].filter((element) => writtenIn(element));

    expect(kept).toEqual([...document.body.querySelectorAll("[data-writes]")]);
    expect(kept).toHaveLength(5);
    expect(writtenIn(document.body)).toBe(false);
    expect(writtenIn(null)).toBe(false);
  });
});
