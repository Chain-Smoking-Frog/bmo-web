import { describe, expect, test } from "bun:test";

import { questionHearer } from "../../../apps/web/server/utils/room-hearers";

import type { SectionAccessMap } from "../../../apps/web/shared/sections";

// Which logins a question rings, and where each answers it (docs/web.md, 「Notifications」).

// The sections each account holds; one named by none has them unread.
const SECTIONS: Readonly<Record<string, SectionAccessMap>> = {
  2: { live: { read: true, write: true } },
  3: { live: { read: false, write: false } },
  4: { live: { read: true, write: false } }
};

const hearer = questionHearer({
  users: async () => [
    { user: "1", name: "account-a" },
    { user: "2", name: "account-b" },
    { user: "3", name: "account-c" },
    { user: "4", name: "account-d" },
    { user: "5", name: "account-e" }
  ],
  administers: async (user) => user === 1,
  now: () => 0,
  holdMs: 60_000,
  sections: async (account) => {
    const access = SECTIONS[account];

    if (access === undefined) throw new Error("the account service is away");

    return access;
  },
  room: async (account) => {
    if (account === 3) throw new Error("the receiver is away");

    return account === null ? null : 100 + account;
  }
});

describe("a question put to a person", () => {
  test("naming an account is that account's alone, at its own room, the administrator left out", async () => {
    expect(await hearer("account-b", "2")).toEqual({ room: 102, board: null });
    expect(await hearer("account-a", "2")).toBeNull();
    expect(await hearer("account-c", "2")).toBeNull();
  });

  test("naming no account is the administrator's, and never a login's that names no user", async () => {
    expect(await hearer("account-a", null)).toEqual({ room: 101, board: null });
    expect(await hearer("console", null)).toBeNull();
  });

  test("is still heard where the room it is answered in could not be read", async () => {
    expect(await hearer("account-c", "3")).toEqual({ room: null, board: 3 });
  });

  test("naming no account is also a live writer's, and never a reader's alone", async () => {
    expect(await hearer("account-b", null)).toEqual({ room: 102, board: null });
    expect(await hearer("account-d", null)).toBeNull();
    expect(await hearer("account-c", null)).toBeNull();
  });
});

describe("the items a login may see", () => {
  test("are every item for a live reader, and its own where the sections could not be read", async () => {
    expect(await hearer("account-d", "4")).toEqual({ room: 104, board: null });
    expect(await hearer("account-e", "5")).toEqual({ room: 105, board: 5 });
  });
});
