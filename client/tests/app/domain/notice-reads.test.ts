import { describe, expect, test } from "bun:test";

import { noticeKeys, readKeys, unreadCount } from "../../../apps/web/app/domain/notice-reads";

import type { HeldItem } from "../../../apps/web/shared/types";

function held(id: number, outcome: "met" | null): HeldItem {
  return { id, title: `item-${id}`, reason: "", kind: null, waits: [{ item: 1, until: "done", outcome }] };
}

const questions = [{ id: 4 }, { id: 5 }];
const checks = [{ id: 8, title: "item-8", check: "look" }];

describe("the keys of the notices", () => {
  test("a held item still waiting has none, one that waits on a decision alone has one", () => {
    expect(noticeKeys([], [], [], [held(1, null)])).toEqual([]);
    expect(noticeKeys([{ key: "s:login:a:9" }], questions, checks, [held(2, "met")])).toEqual(["s:login:a:9", "q:4", "q:5", "c:8", "h:2"]);
  });
});

describe("the unread count", () => {
  const keys = noticeKeys([], questions, checks, []);

  test("is every notice before any is read", () => {
    expect(unreadCount(keys, [])).toBe(3);
  });

  test("is zero once all are read, and one for a question that comes after", () => {
    expect(unreadCount(keys, keys)).toBe(0);
    expect(unreadCount([...keys, "q:6"], keys)).toBe(1);
  });
});

describe("reading what the server kept", () => {
  test("keeps strings once each and nothing else, and a wrong shape is none", () => {
    expect(readKeys({ read: ["q:1", "q:1", 3, "", "c:2"] })).toEqual(["q:1", "c:2"]);
    expect(readKeys(null)).toEqual([]);
    expect(readKeys({ read: "q:1" })).toEqual([]);
  });
});
