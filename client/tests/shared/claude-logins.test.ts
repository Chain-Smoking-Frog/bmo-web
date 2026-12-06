import { describe, expect, test } from "bun:test";

import {
  loginNumbers,
  loginOwnerKey,
  loginText,
  loginsOfOwner,
  namedLoginNumber,
  nextLoginNumber,
  PLATFORM_OWNER
} from "../../apps/web/shared/claude-logins";
import { wording } from "../../apps/web/shared/wording";

import type { LoginRow } from "../../apps/web/shared/claude-logins";

// What the console calls one of a reader's Claude logins (docs/web.md, 「System and organisation」, the supply tab). The agency names
// a login it names itself in one of two ways: the platform's `claude-NN`, one past every login the platform holds, and
// a person's own `u<account>-claude-NN`, their account in front. The screen counts the logins of one account against
// each other from one; a name the agency made is never a word a reader is shown, and only a name a person gave stands
// as it is written. Nothing of the name, the id or the owner is changed here.

function login(id: string, name: string, userId: number | null = null): LoginRow {
  return { id, name, userId };
}

const UNTOLD: LoginRow = { id: "untold", name: "claude-04" };

describe("a login's number within its own account", () => {
  test("runs in the order the agency's numbers stand, not the order the rows walk", () => {
    const rows = [login("a", "claude-07", 7), login("b", "claude-03", 7), login("c", "claude-05", 7)];

    expect([...loginNumbers(rows).entries()]).toEqual([["b", 1], ["c", 2], ["a", 3]]);
  });

  test("counts the platform's own logins apart from a person's, though one list carries both", () => {
    const rows = [login("p1", "claude-01"), login("o1", "claude-02", 1), login("p2", "claude-03")];
    const numbers = loginNumbers(rows);

    expect(numbers.get("p1")).toBe(1);
    expect(numbers.get("p2")).toBe(2);
    expect(numbers.get("o1")).toBe(1);
  });

  test("counts nothing for a login whose name numbers nothing, nor for one whose owner the screen is not told", () => {
    const rows = [login("kept", "work-machine"), UNTOLD, login("first", "claude-01")];
    const numbers = loginNumbers(rows);

    expect(numbers.has("kept")).toBe(false);
    expect(numbers.has("untold")).toBe(false);
    expect(numbers.get("first")).toBe(1);
    expect(loginText(wording, "work-machine", numbers.get("kept") ?? null)).toBe("work-machine");
    // The one whose owner is untold still reads by the number its name carries, never by the name.
    expect(loginText(wording, UNTOLD.name, numbers.get("untold") ?? null)).toBe(wording("supply.label.login_numbered", { number: "04" }));
  });

  test("tells the platform's own logins apart as one account and hands them to a box that adds one", () => {
    const rows = [login("p1", "claude-01"), login("o1", "claude-02", 1), login("p2", "claude-03")];

    expect(loginOwnerKey(login("p1", "claude-01"))).toBe(PLATFORM_OWNER);
    expect(loginOwnerKey(UNTOLD)).toBeNull();
    expect(loginsOfOwner(rows, PLATFORM_OWNER).map((one) => one.id)).toEqual(["p1", "p2"]);
    expect(loginsOfOwner(rows, loginOwnerKey(login("o1", "claude-02", 1)))).toEqual([login("o1", "claude-02", 1)]);
    expect(loginsOfOwner(rows, null)).toEqual([]);
  });
});

describe("a person's own login, which the agency names with their account in front", () => {
  test("reads by its number among that person's own, whatever id it is addressed by", () => {
    const rows = [login("u72-claude-02", "u72-claude-02", 72), login("claude-04", "u72-claude-01", 72), login("p1", "claude-01"), login("u9-claude-01", "u9-claude-01", 9)];
    const numbers = loginNumbers(rows);

    expect([numbers.get("claude-04"), numbers.get("u72-claude-02"), numbers.get("p1"), numbers.get("u9-claude-01")]).toEqual([1, 2, 1, 1]);
    expect(rows.map((one) => loginText(wording, one.name, numbers.get(one.id)))).toEqual(["02", "01", "01", "01"].map((number) => wording("supply.label.login_numbered", { number })));
  });

  test("is counted among its person's own by the account its name carries where the screen is not told whose it is", () => {
    const rows: LoginRow[] = [{ id: "later", name: "u72-claude-03" }, { id: "first", name: "u72-claude-01" }, { id: "other", name: "u9-claude-02" }];

    expect(loginOwnerKey(rows[0]!)).toBe("user:72");
    expect([...loginNumbers(rows).entries()]).toEqual([["first", 1], ["later", 2], ["other", 1]]);
    expect(loginsOfOwner(rows, "user:72").map((one) => one.id)).toEqual(["later", "first"]);
  });

  test("gives a new sign-in's name its number among the person's own", () => {
    const own = [login("a", "u72-claude-01", 72), login("b", "u72-claude-02", 72)];

    expect(nextLoginNumber(own, "u72-claude-03")).toBe(3);
    expect(namedLoginNumber("u72-claude-01")).toBe(1);
    expect(namedLoginNumber("u72-claude-3")).toBe(3);
    expect(namedLoginNumber("u-claude-01")).toBeNull();
    expect(namedLoginNumber("x72-claude-01")).toBeNull();
    expect(namedLoginNumber("u72-claude-01-old")).toBeNull();
  });
});

describe("a sign-in the agency has just named", () => {
  test("takes the number its name gives it among the logins it will stand beside", () => {
    const own = [login("a", "claude-03", 7), login("b", "claude-05", 7)];

    expect(nextLoginNumber(own, "claude-07")).toBe(3);
    expect(nextLoginNumber(own, "claude-04")).toBe(2);
    expect(nextLoginNumber([], "claude-03")).toBe(1);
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
    expect(loginText(wording, "u72-claude-01", undefined)).toBe(wording("supply.label.login_numbered", { number: "01" }));
    expect(loginText(wording, "work-machine", null)).toBe("work-machine");
  });
});
