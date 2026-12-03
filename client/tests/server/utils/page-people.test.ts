import { describe, expect, test } from "bun:test";

import { standInAccountService } from "../../support/account-service";

// One page's numbered senders read as people (docs/web.md, 「Profile photos」): the console account behind each
// number the page holds and the name that person last went by there, so one person stands as one sender in the room's
// line whichever chat service their words came in on. Where the account service cannot answer, every number keeps its
// own name and stands on its own. A number the page does not hold is not read here at all: the room's line, its
// quotes and its find work from the rows the page carries, and the member sheet and the pictures ask their own road.

const LINKED_ONE = 41;
const LINKED_TWO = 42;
const UNLINKED = 43;

const service = standInAccountService({
  users: [
    { id: 1, name: "boss", administrator: true },
    { id: 7, name: "carol", fullName: "Carol Person", senders: [LINKED_ONE, LINKED_TWO] }
  ]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

const { pagePeople } = await import("../../../apps/web/server/utils/archive");

const row = (senderId: number | null, senderName: string, sentAt: number) => ({
  senderId,
  senderName,
  sentAt,
  messageId: `${senderId ?? "none"}@${sentAt}`
});

describe("a page's senders read as people", () => {
  test("carry the account behind each of their numbers, and none where no account holds one", async () => {
    const people = await pagePeople([
      row(LINKED_ONE, "Carol", 10),
      row(LINKED_TWO, "Carol", 11),
      row(UNLINKED, "Nobody", 12),
      row(null, "An agent", 13)
    ]);

    expect(people.keyOf(LINKED_ONE)).toBe("a7");
    expect(people.keyOf(LINKED_TWO)).toBe("a7");
    expect(people.keyOf(UNLINKED)).toBeNull();
    expect(people.keyOf(null)).toBeNull();
    expect(people.nameOf(null)).toBeUndefined();
  });

  test("wear the name that person last went by, under whichever of their numbers the row stands", async () => {
    const people = await pagePeople([
      row(LINKED_ONE, "Carol oldest", 5),
      row(LINKED_ONE, "Carol here", 10),
      row(LINKED_TWO, "Carol elsewhere", 20)
    ]);

    expect(people.nameOf("a7")).toBe("Carol elsewhere");
    expect(people.nameOf(people.keyOf(LINKED_ONE))).toBe("Carol elsewhere");
    expect(people.nameOf(people.keyOf(LINKED_TWO))).toBe("Carol elsewhere");
  });

  test("keep every number on its own where the account service does not answer", async () => {
    service.stop();

    const people = await pagePeople([row(LINKED_ONE, "Carol here", 10), row(LINKED_TWO, "Carol elsewhere", 20)]);

    expect(people.keyOf(LINKED_ONE)).toBeNull();
    expect(people.nameOf(null)).toBeUndefined();
  });
});
