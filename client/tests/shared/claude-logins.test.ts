import { describe, expect, test } from "bun:test";

import {
  loginNumbers,
  loginOwnerKey,
  loginText,
  namedLoginNumber,
  nextLoginNumber,
  NO_OWNER
} from "../../apps/web/shared/claude-logins";
import { wording } from "../../apps/web/shared/wording";

import type { LoginRow } from "../../apps/web/shared/claude-logins";

// What the console calls one of a reader's Claude logins (docs/web.md, 「System and organisation」, the supply tab). The agency names
// a login it names itself in one of two ways: the platform's `claude-NN`, one past every login the platform holds, and
// a person's own `u<account>-claude-NN`, their account in front. The screen counts the logins of one list from one, so
// no two rows of it read alike; a name the agency made is never a word a reader is shown, and only a name a person gave
// stands as it is written. Nothing of the name, the id or the owner is changed here.

function login(id: string, name: string, userId: number | null = null): LoginRow {
  return { id, name, userId };
}

const UNTOLD: LoginRow = { id: "untold", name: "claude-04" };

describe("a login's number within its list", () => {
  test("runs in the order the agency's numbers stand, not the order the rows walk", () => {
    const rows = [login("a", "claude-07", 7), login("b", "claude-03", 7), login("c", "claude-05", 7)];

    expect([...loginNumbers(rows).entries()]).toEqual([["b", 1], ["c", 2], ["a", 3]]);
  });

  test("never gives two logins of one list the same number, whoever owns each", () => {
    const rows = [login("p1", "claude-01"), login("o1", "claude-01", 1), login("p2", "claude-03"), login("u70", "u70-claude-01", 70), login("u72", "u72-claude-01", 72)];
    const numbers = loginNumbers(rows);

    // The accounts stand in the order they first appear, each one's own logins together.
    expect([...numbers.entries()]).toEqual([["p1", 1], ["p2", 2], ["o1", 3], ["u70", 4], ["u72", 5]]);
    expect(new Set(rows.map((one) => loginText(wording, one.name, numbers.get(one.id)))).size).toBe(rows.length);
  });

  test("counts nothing for a login whose name numbers nothing, and counts one whose owner is untold among the rest", () => {
    const rows = [login("kept", "work-machine"), UNTOLD, login("first", "claude-01")];
    const numbers = loginNumbers(rows);

    expect(numbers.has("kept")).toBe(false);
    expect([numbers.get("untold"), numbers.get("first")]).toEqual([1, 2]);
    expect(loginText(wording, "work-machine", numbers.get("kept") ?? null)).toBe("work-machine");
  });

  test("tells the platform's own logins apart from a person's", () => {
    expect(loginOwnerKey(login("p1", "claude-01"))).toBe(NO_OWNER);
    expect(loginOwnerKey(login("o1", "claude-02", 1))).toBe("user:1");
    expect(loginOwnerKey(UNTOLD)).toBeNull();
  });
});

describe("a person's own login, which the agency names with their account in front", () => {
  test("reads by its number in the list, whatever id it is addressed by", () => {
    const rows = [login("u5-claude-02", "u5-claude-02", 5), login("claude-04", "u5-claude-01", 5), login("p1", "claude-01"), login("u9-claude-01", "u9-claude-01", 9)];
    const numbers = loginNumbers(rows);

    expect([numbers.get("claude-04"), numbers.get("u5-claude-02"), numbers.get("p1"), numbers.get("u9-claude-01")]).toEqual([1, 2, 3, 4]);
    expect(rows.map((one) => loginText(wording, one.name, numbers.get(one.id)))).toEqual(["02", "01", "03", "04"].map((number) => wording("supply.label.login_numbered", { number })));
  });

  test("stands beside its person's own by the account its name carries where the screen is not told whose it is", () => {
    const rows: LoginRow[] = [{ id: "later", name: "u5-claude-03" }, { id: "other", name: "u9-claude-02" }, { id: "first", name: "u5-claude-01" }];

    expect(loginOwnerKey(rows[0]!)).toBe("user:5");
    expect([...loginNumbers(rows).entries()]).toEqual([["first", 1], ["later", 2], ["other", 3]]);
  });

  test("gives a new sign-in's name its number in the list it joins", () => {
    const own = [login("a", "u5-claude-01", 5), login("b", "u5-claude-02", 5)];

    expect(nextLoginNumber(own, "u5-claude-03")).toBe(3);
    expect(namedLoginNumber("u5-claude-01")).toBe(1);
    expect(namedLoginNumber("u5-claude-3")).toBe(3);
    expect(namedLoginNumber("u-claude-01")).toBeNull();
    expect(namedLoginNumber("x72-claude-01")).toBeNull();
    expect(namedLoginNumber("u5-claude-01-old")).toBeNull();
  });
});

describe("a sign-in the agency has just named", () => {
  test("takes the number its name gives it among the logins it will stand beside", () => {
    const own = [login("a", "claude-03", 7), login("b", "claude-05", 7)];

    expect(nextLoginNumber(own, "claude-07", 7)).toBe(3);
    expect(nextLoginNumber(own, "claude-04", 7)).toBe(2);
    expect(nextLoginNumber([], "claude-03")).toBe(1);
  });

  test("a platform login added among a list counts past every login standing ahead of the platform's", () => {
    const rows = [login("p1", "claude-01"), login("o1", "claude-01", 1)];

    expect(nextLoginNumber(rows, "claude-02", null)).toBe(2);
  });

  test("has no number when its name carries none, which leaves the name standing", () => {
    expect(nextLoginNumber([login("a", "claude-03", 7)], "hand-named")).toBeNull();
    expect(namedLoginNumber("claude-03")).toBe(3);
    expect(namedLoginNumber("claude-3")).toBe(3);
    expect(namedLoginNumber("Claude-007")).toBeNull();
    expect(namedLoginNumber("claude-03-token")).toBeNull();
  });
});

describe("what a screen calls a login", () => {
  test("is its number in the pack's words, two figures at least", () => {
    const numbered = (number: number) => loginText(wording, "claude-09", number);

    expect(numbered(1)).toBe(wording("supply.label.login_numbered", { number: "01" }));
    expect(numbered(9)).toBe(wording("supply.label.login_numbered", { number: "09" }));
    expect(numbered(12)).toBe(wording("supply.label.login_numbered", { number: "12" }));
    expect(numbered(100)).toBe(wording("supply.label.login_numbered", { number: "100" }));
  });

  // A name the agency made is its code, never a word a reader is shown: where no number was counted for it, the number
  // it carries stands instead. A name a person gave is theirs, and stands as they wrote it.
  test("is the number a name the agency made carries where none was counted, and a name a person gave as it is", () => {
    expect(loginText(wording, "claude-04", null)).toBe(wording("supply.label.login_numbered", { number: "04" }));
    expect(loginText(wording, "u5-claude-01", undefined)).toBe(wording("supply.label.login_numbered", { number: "01" }));
    expect(loginText(wording, "work-machine", null)).toBe("work-machine");
  });

  test("is the short number beside the provider's name, and a name a person gave as it is", () => {
    expect(loginText(wording, "claude-04", 1, false)).toBe(wording("supply.label.login_numbered_short", { number: "01" }));
    expect(loginText(wording, "u5-claude-02", null, false)).toBe(wording("supply.label.login_numbered_short", { number: "02" }));
    expect(loginText(wording, "work-machine", null, false)).toBe("work-machine");
  });
});
