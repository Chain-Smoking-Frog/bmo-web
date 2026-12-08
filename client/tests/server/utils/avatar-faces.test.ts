import { beforeEach, describe, expect, test } from "bun:test";

import { SENDERS_WORD, onConsoleEvent } from "../../../apps/web/server/utils/console-events";

import { linkSender, removeAccount } from "../../../apps/web/server/utils/account-service";
import { standInAccountService, type StandInPicture } from "../../support/account-service";
import { answer, standIn } from "../../support/units";

// The one place the console answers what face a numbered person and a chat agent wear (docs/web.md, 「Profile
// photos」): a console user's photo registered with the account service, worn by every number the account holds
// whatever the receiver keeps under it, and nothing else; anyone else's chat service picture; a chat agent the picture
// set for it in the console, by its name, a number it speaks under wearing nothing; and a one-to-one with a console
// user wearing the photo they registered or none. No chat service is named or asked, and no picture stands in for
// another.

// An account that registered a photo of its own, wearing it under a number whose chat service handed in a newer
// picture than it, a second whose chat service handed in a newer one still, and a third a chat service has handed
// nothing in for.
const SETTERS_CONSOLE = 6_101;
const SETTERS_MESSENGER = 6_102;
const SETTERS_NEW = 6_103;
// An account that registered no photo, two of its numbers carrying chat services' photos of different ages and a third
// carrying none.
const PLAIN_ONE = 6_001;
const PLAIN_TWO = 6_002;
const PLAIN_BARE = 6_003;
// A user made for a sender alone, who may not sign in and so is no console user.
const SENDER_ONLY = 6_201;
const SENDERS_ONLY_ID = 62;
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

// A photo the setter registered at a moment.
function registered(setAt: number): StandInPicture {
  return { setAt, type: "image/png", bytes: new Uint8Array([1, 2, 3]) };
}

const service = standInAccountService({
  users: [
    { id: ADMINISTRATOR, name: "boss", administrator: true },
    { id: SETTER, name: "setter", senders: [SETTERS_CONSOLE, SETTERS_MESSENGER, SETTERS_NEW, OWNERS_ROOM], picture: registered(300) },
    { id: PLAIN, name: "plain", senders: [PLAIN_ONE, PLAIN_TWO, PLAIN_BARE] },
    { id: SENDERS_ONLY_ID, name: "sender-only", senders: [SENDER_ONLY], signsIn: false, picture: registered(10) }
  ]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

const { agentPictures, avatarFaces, chosenPictures } = await import("../../../apps/web/server/utils/avatar-faces");

// What the console answers for one subject, of a room the reader reads.
async function shown(kind: string, id: number, rooms: ReadonlySet<number> = READS): Promise<string | undefined> {
  return (await avatarFaces(rooms)).find((ref) => ref.kind === kind && ref.id === id)?.url;
}

// The one address the setter's photo is read at under every number they hold: their lowest number's.
const face = (moment: number): string => `/api/avatars/person/${SETTERS_CONSOLE}?v=${moment}`;

// The setter as the stand-in keeps them, while they stand.
const setter = () => service.users.find((one) => one.id === SETTER);

const words: string[] = [];

onConsoleEvent((event) => {
  words.push(event.name);
});

beforeEach(() => {
  words.length = 0;

  const person = setter();

  if (person !== undefined) person.picture = registered(300);

  kept = [
    { kind: "room", id: SETTERS_ROOM, takenAt: 60 },
    { kind: "room", id: PLAIN_ROOM, takenAt: 70 },
    { kind: "room", id: TITLED_ROOM, takenAt: 80 },
    { kind: "room", id: OWNERS_ROOM, takenAt: 90 },
    { kind: "person", id: SETTERS_MESSENGER, takenAt: 900 },
    { kind: "person", id: SETTERS_CONSOLE, takenAt: 600 },
    { kind: "person", id: PLAIN_ONE, takenAt: 100 },
    { kind: "person", id: PLAIN_TWO, takenAt: 200 },
    { kind: "person", id: NOBODYS, takenAt: 400 },
    { kind: "person", id: SENDER_ONLY, takenAt: 450 },
    { kind: "person", id: STRAYS, takenAt: 500 },
    { kind: "person", id: AGENTS, takenAt: 950 }
  ];
});

describe("the face one account wears", () => {
  test("is the photo the person registered, under every number, though a chat service handed in a newer one", async () => {
    expect(await shown("person", SETTERS_CONSOLE)).toBe(face(300));
    expect(await shown("person", SETTERS_MESSENGER)).toBe(face(300));
  });

  test("reaches a number carrying no picture of its own, so a new chat service sets nothing", async () => {
    expect(await shown("person", SETTERS_NEW)).toBe(face(300));
  });

  test("stands though the receiver keeps no picture under any of the account's numbers", async () => {
    kept = kept.filter((row) => ![SETTERS_CONSOLE, SETTERS_MESSENGER].includes(row.id));

    expect(await shown("person", SETTERS_CONSOLE)).toBe(face(300));
    expect(await shown("room", SETTERS_ROOM)).toBe(face(300));
  });

  test("is none where the account registered none, never a chat service's picture of one of its numbers", async () => {
    expect(await shown("person", PLAIN_ONE)).toBeUndefined();
    expect(await shown("person", PLAIN_TWO)).toBeUndefined();
  });

  test("leaves a number of an account that set none, carrying no picture, unlisted, so it stands as its letter", async () => {
    expect(await shown("person", PLAIN_BARE)).toBeUndefined();
  });

  test("is its chat service's own picture for a user made for a sender alone, who is no console user", async () => {
    expect(await shown("person", SENDER_ONLY)).toBe(`/api/avatars/person/${SENDER_ONLY}?v=450`);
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

  test("wears none though the picture set for the agent stands under it: the agent wears it by its name", async () => {
    kept.find((row) => row.id === AGENTS)!.set = true;

    expect(await shown("person", AGENTS)).toBeUndefined();
  });
});

describe("a picture set in the console under a person's number", () => {
  test("is no person's face, since a person wears their chat service's picture or their own registered photo", async () => {
    kept.find((row) => row.id === NOBODYS)!.set = true;

    expect(await shown("person", NOBODYS)).toBeUndefined();
  });
});

describe("an agent's face", () => {
  test("is the picture set for it in the console under its number", async () => {
    kept.find((row) => row.id === AGENTS)!.set = true;

    expect((await agentPictures()).get("agent-a")).toEqual({ kind: "person", id: AGENTS, takenAt: 950, set: true });
  });

  test("is none where only a chat service's picture stands under its number", async () => {
    expect((await agentPictures()).get("agent-a")).toBeNull();
  });

  const row = (id: number, takenAt: number, set = true) => ({ kind: "person" as const, id, takenAt, set });

  test("is the newest picture set under any number it speaks under", () => {
    const chosen = chosenPictures([row(1, 10), row(2, 30), row(3, 20)], [{ name: "agent-a", numbers: [1, 2, 3] }], new Set());

    expect(chosen.get("agent-a")).toEqual(row(2, 30));
  });

  test("is never a room's picture nor one set under a number another agent or a console user speaks under", () => {
    const chosen = chosenPictures(
      [{ kind: "room", id: 1, takenAt: 90, set: true }, row(2, 80), row(3, 70), row(4, 10)],
      [
        { name: "agent-a", numbers: [1, 2, 3, 4] },
        { name: "agent-b", numbers: [2] }
      ],
      new Set([3])
    );

    expect(chosen.get("agent-a")).toEqual(row(4, 10));
    expect(chosen.get("agent-b")).toBeNull();
  });
});

describe("a one-to-one", () => {
  test("wears the photo its person registered, so the room list and the conversation read alike", async () => {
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
    setter()!.picture = registered(350);

    expect(await shown("person", SETTERS_CONSOLE)).toBe(face(350));
    expect(await shown("person", SETTERS_NEW)).toBe(face(350));
  });

  test("leaves every number of the account, and the one-to-one with it, as its letter", async () => {
    delete setter()!.picture;

    expect(await shown("person", SETTERS_MESSENGER)).toBeUndefined();
    expect(await shown("person", SETTERS_CONSOLE)).toBeUndefined();
    expect(await shown("person", SETTERS_NEW)).toBeUndefined();
    expect(await shown("room", SETTERS_ROOM)).toBeUndefined();
  });

  test("leaves an account with nothing to wear unlisted, so each of its numbers stands as a letter", async () => {
    delete setter()!.picture;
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
