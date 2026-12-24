import { expect, test } from "bun:test";

import { QUESTION_HUSH_MS, QuestionHush } from "../../../apps/web/server/utils/question-hush";

// Whom a room's next notification leaves out after a question rang them (docs/web.md, 「Notifications」).

function bench() {
  let clock = 1_000_000;
  const hush = new QuestionHush(() => clock);

  return {
    hush,
    pass: (ms: number) => {
      clock += ms;
    }
  };
}

test("a login is answered once, at the room its question rang", () => {
  const { hush } = bench();

  hush.rang(101, "account-a");
  hush.rang(102, "account-b");

  expect([...hush.take(101)]).toEqual(["account-a"]);
  expect([...hush.take(101)]).toEqual([]);
  expect([...hush.take(102)]).toEqual(["account-b"]);
});

test("a login is left out no longer than the time set", () => {
  const { hush, pass } = bench();

  hush.rang(101, "account-a");
  pass(QUESTION_HUSH_MS - 1);
  hush.rang(101, "account-b");
  pass(2);

  expect([...hush.take(101)]).toEqual(["account-b"]);
});

test("a note taken back leaves another question's note of the same login standing", () => {
  const { hush } = bench();
  const unnote = hush.rang(101, "account-a");

  unnote();
  expect([...hush.take(101)]).toEqual([]);

  const first = hush.rang(101, "account-a");

  hush.rang(101, "account-a");
  first();
  expect([...hush.take(101)]).toEqual(["account-a"]);
});
