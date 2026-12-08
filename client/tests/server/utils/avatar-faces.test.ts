import { beforeEach, describe, expect, test } from "bun:test";

import { SENDERS_WORD, onConsoleEvent } from "../../../apps/web/server/utils/console-events";

import { linkSender, removeAccount } from "../../../apps/web/server/utils/account-service";
import { standInAccountService } from "../../support/account-service";
import { answer, standIn } from "../../support/units";

// The one place the console answers what face a numbered person wears (docs/web.md, 「Profile photos」): a console
// user's newest photo set in the console, worn by every number the account holds, and nothing else; anyone else's chat
// service picture; an agent's number only the picture set for the agent in the console; and a one-to-one with a console
// user wearing the photo they set or none. No chat service is named or asked, and no picture stands in for another.

// An account that set a photo of its own, wearing it beside a second number a chat service gave a newer photo of and
// a third a chat service has handed nothing in for.
const SETTERS_CONSOLE = 6_101;
const SETTERS_MESSENGER = 6_102;
const SETTERS_NEW = 6_103;
// An account that set no photo, two of its numbers carrying chat services' photos of different ages and a third
// carrying none.
const PLAIN_ONE = 6_001;
const PLAIN_TWO = 6_002;
const PLAIN_BARE = 6_003;
// Two people no account holds.
const NOBODYS = 7_001;
const STRAYS = 7_002;
// The number a chat agent's words stand under.
const AGENTS = 8_001;
// The rooms: two the console names from the person it is with, one with a title of its own standing under the same
// number as a person, another room, and the owner's private room.
const SETTERS_ROOM = 6_101;
const PLAIN_ROOM = 6_001;
const TITLED_ROOM = 6_102;
const TEAM_ROOM = -5_001;
// The owner's private room stands under a number of the account that set a photo, kept private to his account.
const OWNERS_ROOM = 6_104;

const SETTER = 61;
const PLAIN = 60;
const ADMINISTRATOR = 1;

const READS = new Set([SETTERS_ROOM, PLAIN_ROOM, TITLED_ROOM, TEAM_ROOM]);

interface Row {
  kind: string;
  id: number;
  takenAt: number;
  set?: boolean;
}

// The pictures the receiver keeps, as each test leaves them.
let kept: Row[] = [];

const receiver = standIn("RECEIVER", (asked) => {
  const path = asked.path.split("?")[0]!;

  if (path === "/avatars") return answer({ items: kept, more: false });

  if (path === "/rooms") {
    return answer({
      items: [
        { id: SETTERS_ROOM, title: null },
        { id: PLAIN_ROOM, title: null },
        { id: TITLED_ROOM, title: "Team room" },
        { id: TEAM_ROOM, title: "Another room" },
        { id: OWNERS_ROOM, title: null, privateOf: ADMINISTRATOR }
      ],
      more: false
    });
  }

  if (/^\/rooms\/-?\d+\/own-number$/.test(path)) return answer({ number: AGENTS });

  return answer({ error: "no such route", code: "not-found" }, 404);
});

standIn("AGENCY", (asked) => (asked.path.startsWith("/supervisors/") ? answer({ items: [] }) : answer({ items: [{ name: "agent-a", label: "Agent A" }] })));

process.env.RECEIVER_TOKEN = "the receiver's token";

const service = standInAccountService({
  users: [
    { id: ADMINISTRATOR, name: "boss", administrator: true },
    { id: SETTER, name: "setter", senders: [SETTERS_CONSOLE, SETTERS_MESSENGER, SETTERS_NEW, OWNERS_ROOM] },
    { id: PLAIN, name: "plain", senders: [PLAIN_ONE, PLAIN_TWO, PLAIN_BARE] }
  ]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

const { avatarFaces } = await import("../../../apps/web/server/utils/avatar-faces");

// What the console answers for one subject, of a room the reader reads.
async function shown(kind: string, id: number, rooms: ReadonlySet<number> = READS): Promise<string | undefined> {
  return (await avatarFaces(rooms)).find((ref) => ref.kind === kind && ref.id === id)?.url;
}

const face = (moment: number): string => `/api/avatars/person/${SETTERS_CONSOLE}?v=${moment}`;

const words: string[] = [];

onConsoleEvent((event) => {
  words.push(event.name);
});

beforeEach(() => {
  words.length = 0;

  kept = [
    { kind: "room", id: SETTERS_ROOM, takenAt: 60 },
    { kind: "room", id: PLAIN_ROOM, takenAt: 70 },
    { kind: "room", id: TITLED_ROOM, takenAt: 80 },
    { kind: "room", id: OWNERS_ROOM, takenAt: 90 },
    { kind: "person", id: SETTERS_MESSENGER, takenAt: 900 },
    { kind: "person", id: SETTERS_CONSOLE, takenAt: 300, set: true },
    { kind: "person", id: PLAIN_ONE, takenAt: 100 },
    { kind: "person", id: PLAIN_TWO, takenAt: 200 },
    { kind: "person", id: NOBODYS, takenAt: 400 },
    { kind: "person", id: STRAYS, takenAt: 500 },
    { kind: "person", id: AGENTS, takenAt: 950 }
  ];
});

describe("the face one account wears", () => {
  test("is the photo the console set, under every number, beside one a chat service handed in later", async () => {
    expect(await shown("person", SETTERS_CONSOLE)).toBe(face(300));
    expect(await shown("person", SETTERS_MESSENGER)).toBe(face(300));
  });

  test("reaches a number carrying no picture of its own, so a new chat service sets nothing", async () => {
    expect(await shown("person", SETTERS_NEW)).toBe(face(300));
  });

  test("is none where the account set none, never a chat service's picture of one of its numbers", async () => {
    expect(await shown("person", PLAIN_ONE)).toBeUndefined();
    expect(await shown("person", PLAIN_TWO)).toBeUndefined();
  });

  test("leaves a number of an account that set none, carrying no picture, unlisted, so it stands as its letter", async () => {
    expect(await shown("person", PLAIN_BARE)).toBeUndefined();
  });

  test("is its chat service's own picture for a person no account holds", async () => {
    expect(await shown("person", NOBODYS)).toBe("/api/avatars/person/7001?v=400");
  });

  test("is none for a one-to-one whose console user set none, never the room's chat service picture", async () => {
    expect(await shown("room", PLAIN_ROOM)).toBeUndefined();
    expect(await shown("room", TEAM_ROOM)).toBeUndefined();
  });
});

describe("an agent's number", () => {
  test("wears no picture a chat service handed in under it", async () => {
    expect(await shown("person", AGENTS)).toBeUndefined();
  });

  test("wears the picture set for the agent in the console", async () => {
    kept.find((row) => row.id === AGENTS)!.set = true;

    expect(await shown("person", AGENTS)).toBe("/api/avatars/person/8001?v=950");
  });
});

describe("a one-to-one", () => {
  test("wears the photo its person set, so the room list and the conversation read alike", async () => {
    expect(await shown("room", SETTERS_ROOM)).toBe(face(300));
  });

  test("keeps its chat service's picture where it has a title of its own", async () => {
    expect(await shown("room", TITLED_ROOM)).toBe("/api/avatars/room/6102?v=80");
  });

  test("is never a private room, which keeps its own picture though its person set a photo", async () => {
    expect(await shown("person", OWNERS_ROOM)).toBe(face(300));
    expect(await shown("room", OWNERS_ROOM, new Set([...READS, OWNERS_ROOM]))).toBe("/api/avatars/room/6104?v=90");
  });

  test("keeps its own picture where the reader does not read it", async () => {
    expect(await shown("room", SETTERS_ROOM, new Set([PLAIN_ROOM]))).toBe("/api/avatars/room/6101?v=60");
  });

  test("asks the receiver for no room list where no room read stands under a console user's number", async () => {
    await shown("room", TEAM_ROOM);
    receiver.asked.length = 0;

    expect(await shown("room", TEAM_ROOM, new Set([TEAM_ROOM]))).toBeUndefined();
    expect(receiver.asked.map((one) => one.path.split("?")[0])).toEqual(["/avatars"]);
  });
});

describe("a picture set again or let go", () => {
  test("moves the address every number of the account carries", async () => {
    kept.find((row) => row.kind === "person" && row.id === SETTERS_CONSOLE)!.takenAt = 350;

    expect(await shown("person", SETTERS_CONSOLE)).toBe(face(350));
    expect(await shown("person", SETTERS_NEW)).toBe(face(350));
  });

  test("leaves every number of the account, and the one-to-one with it, as its letter", async () => {
    kept = kept.filter((row) => row.set !== true);

    expect(await shown("person", SETTERS_MESSENGER)).toBeUndefined();
    expect(await shown("person", SETTERS_CONSOLE)).toBeUndefined();
    expect(await shown("person", SETTERS_NEW)).toBeUndefined();
    expect(await shown("room", SETTERS_ROOM)).toBeUndefined();
  });

  test("leaves an account with nothing to wear unlisted, so each of its numbers stands as a letter", async () => {
    kept = kept.filter((row) => ![SETTERS_CONSOLE, SETTERS_MESSENGER].includes(row.id));

    const refs = await avatarFaces(READS);

    expect(refs.filter((ref) => ref.kind === "person" && [SETTERS_CONSOLE, SETTERS_MESSENGER, SETTERS_NEW].includes(ref.id))).toEqual([]);
  });
});

describe("a link made or undone", () => {
  test("dresses the number in the account's face the moment the link stands, and says the word every tab hears", async () => {
    expect(await shown("person", NOBODYS)).toBe("/api/avatars/person/7001?v=400");

    await linkSender(SETTER, NOBODYS, String(ADMINISTRATOR));

    expect(await shown("person", NOBODYS)).toBe(face(300));
    expect(words).toEqual([SENDERS_WORD]);
  });

  test("takes the number's chat service picture away where the account it joins set no photo", async () => {
    expect(await shown("person", STRAYS)).toBe("/api/avatars/person/7002?v=500");

    await linkSender(PLAIN, STRAYS, String(ADMINISTRATOR));

    expect(await shown("person", STRAYS)).toBeUndefined();
  });

  test("leaves the number to its own picture again when the account holding it is removed, and says the word", async () => {
    await linkSender(SETTER, NOBODYS, String(ADMINISTRATOR));

    expect(await shown("person", NOBODYS)).toBe(face(300));

    await removeAccount(String(SETTER), {}, String(ADMINISTRATOR));

    expect(await shown("person", NOBODYS)).toBe("/api/avatars/person/7001?v=400");
    expect(words.filter((one) => one === SENDERS_WORD)).toHaveLength(2);
  });
});
