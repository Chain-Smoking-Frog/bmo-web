import { describe, expect, test } from "bun:test";

import { answer, standIn } from "../../support/units";

// Whose picture a picker may show (docs/web.md, 「Profile photos」): a person the reader's directory holds is one the
// reader already finds by name and unit, so their face is the reader's to see wherever no room is shared yet; a
// number linked to no account, or an account the directory does not hold for the reader, shows none.

const READER = 3;
const COLLEAGUE = 12;
const OUTSIDER = 7;

standIn("WEB_SERVER", (one) => {
  const path = one.path.split("?")[0] ?? "";

  if (path === "/senders/users") {
    const senders: number[] = Array.isArray(one.body?.senders) ? one.body.senders : [];
    const users: Record<number, number> = { 120: COLLEAGUE, 70: OUTSIDER };

    return answer({ links: senders.flatMap((sender) => (users[sender] === undefined ? [] : [{ sender, user: String(users[sender]) }])) });
  }
  if (path === `/users/${COLLEAGUE}/person` && one.headers?.["owner-key"] === String(READER)) {
    return answer({ user: String(COLLEAGUE), name: "colleague", organization: "team-a", jobTitle: "" });
  }
  if (/^\/users\/\d+\/person$/.test(path)) return answer({ code: "not-found", error: "No such person." }, 404);

  return answer({ code: "failed", error: "Not served here." }, 500);
}, { headers: true });

const { inDirectoryOf } = await import("../../../apps/web/server/utils/people-faces");
const reader = { name: "reader", id: READER, administrator: false };

describe("a person's picture in a picker", () => {
  test("is the reader's to see where their directory holds the person", async () => {
    expect(await inDirectoryOf(reader, 120)).toBe(true);
  });

  test("is not where the directory does not hold them, the number is linked to nobody, or the reader has no user", async () => {
    expect(await inDirectoryOf(reader, 70)).toBe(false);
    expect(await inDirectoryOf(reader, 999)).toBe(false);
    expect(await inDirectoryOf({ name: "console", id: null, administrator: true }, 120)).toBe(false);
  });
});
