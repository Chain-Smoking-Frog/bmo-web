import { describe, expect, test } from "bun:test";

import { answersQuestion, questionHearer } from "../../../apps/web/server/utils/room-hearers";

// Which logins a question rings, and where each answers it (docs/web.md, 「Notifications」).

const hearer = questionHearer({
  users: async () => [
    { user: "1", name: "account-a" },
    { user: "2", name: "account-b" },
    { user: "3", name: "account-c" }
  ],
  administers: async (user) => user === 1,
  now: () => 0,
  holdMs: 60_000,
  answers: answersQuestion,
  room: async (account) => {
    if (account === 3) throw new Error("the receiver is away");

    return account === null ? null : 100 + account;
  }
});

describe("a question put to a person", () => {
  test("naming an account is that account's alone, at its own room, the administrator left out", async () => {
    expect(await hearer("account-b", "2")).toEqual({ room: 102 });
    expect(await hearer("account-a", "2")).toBeNull();
    expect(await hearer("account-c", "2")).toBeNull();
  });

  test("naming no account is the administrator's, and never a login's that names no user", async () => {
    expect(await hearer("account-a", null)).toEqual({ room: 101 });
    expect(await hearer("console", null)).toBeNull();
  });

  test("is still heard where the room it is answered in could not be read", async () => {
    expect(await hearer("account-c", "3")).toEqual({ room: null });
  });
});
