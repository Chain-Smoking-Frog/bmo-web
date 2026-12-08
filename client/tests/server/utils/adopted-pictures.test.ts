import { beforeEach, describe, expect, test } from "bun:test";

import { SENDERS_WORD, onConsoleEvent } from "../../../apps/web/server/utils/console-events";

import { standInAccountService } from "../../support/account-service";
import { answer, standIn } from "../../support/units";

// A console user's picture once set on the receiver is moved to the account service, where the console keeps every
// console user's picture (docs/web.md, 「Profile photos」): an account that registered none takes the newest such
// picture of its numbers, and every such picture is then let go on the receiver, as the account itself.

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 2]);

// The account that registered none, two of its numbers carrying a picture set in the console and a third a chat
// service's; the account that registered one already; an agent's number, linked to no account, with its own picture
// set in the console; and an account whose picture the receiver lists but cannot serve.
const BARE = 70;
const BARE_OLDER = 700;
const BARE_NEWER = 701;
const BARE_MESSENGER = 702;
const HOLDER = 71;
const HOLDERS = 710;
const AGENTS = 720;
const LOST = 73;
const LOSTS = 730;

interface Row {
  kind: string;
  id: number;
  takenAt: number;
  set: boolean;
}

let kept: Row[] = [];

const receiver = standIn(
  "RECEIVER",
  (asked) => {
    const path = asked.path.split("?")[0]!;
    const person = path.match(/^\/people\/(\d+)\/avatar$/);
    const dropped = path.match(/^\/avatars\/person\/(\d+)$/);

    if (path === "/avatars") return answer({ items: kept, more: false });
    if (person !== null) {
      const id = Number(person[1]);

      if (id === LOSTS) return answer({ error: "no picture is kept", code: "not-found" }, 404);

      return new Response(id === BARE_NEWER ? PNG : JPEG, { headers: { "content-type": id === BARE_NEWER ? "image/png" : "image/jpeg" } });
    }
    if (dropped !== null && asked.method === "DELETE") {
      // Let go, the picture its chat service handed in stands again.
      const row = kept.find((one) => one.kind === "person" && one.id === Number(dropped[1]));

      if (row === undefined) return answer({ error: "no picture is kept", code: "not-found" }, 404);
      row.set = false;

      return new Response(null, { status: 204 });
    }

    return answer({ error: "no such route", code: "not-found" }, 404);
  },
  { headers: true }
);

process.env.RECEIVER_TOKEN = "the receiver's token";

const service = standInAccountService({
  users: [
    { id: 1, name: "boss", administrator: true },
    { id: BARE, name: "person-a", senders: [BARE_OLDER, BARE_NEWER, BARE_MESSENGER] },
    { id: HOLDER, name: "person-b", senders: [HOLDERS], picture: { setAt: 5, type: "image/gif", bytes: new Uint8Array([0x47]) } },
    { id: LOST, name: "person-c", senders: [LOSTS] }
  ]
});

process.env.WEB_SERVER_ADDRESS = service.address;
process.env.WEB_SERVER_TOKEN = service.token;

const { adoptReceiverPictures } = await import("../../../apps/web/server/utils/adopted-pictures");

const user = (id: number) => service.users.find((one) => one.id === id)!;
const drops = () => receiver.asked.filter((one) => one.method === "DELETE").map((one) => [one.path, one.headers?.["owner-key"], one.headers?.["owner-role"]]);

const words: string[] = [];

onConsoleEvent((event) => {
  words.push(event.name);
});

beforeEach(() => {
  words.length = 0;
  receiver.asked.length = 0;
  service.pictureCallers.length = 0;
  delete user(BARE).picture;
  kept = [
    { kind: "person", id: BARE_OLDER, takenAt: 100, set: true },
    { kind: "person", id: BARE_NEWER, takenAt: 200, set: true },
    { kind: "person", id: BARE_MESSENGER, takenAt: 900, set: false },
    { kind: "person", id: HOLDERS, takenAt: 300, set: true },
    { kind: "person", id: AGENTS, takenAt: 400, set: true },
    { kind: "room", id: BARE_OLDER, takenAt: 50, set: true }
  ];
});

describe("a console user's picture set on the receiver", () => {
  test("becomes the account's, the newest of its numbers, where it registered none, written as the account, and every tab is told", async () => {
    expect(await adoptReceiverPictures()).toEqual({ adopted: 1, failed: 0 });
    expect(words).toEqual([SENDERS_WORD]);
    expect(user(BARE).picture?.type).toBe("image/png");
    expect([...user(BARE).picture!.bytes]).toEqual([...PNG]);
    expect(service.pictureCallers).toEqual([String(BARE)]);
  });

  test("leaves a picture the account registered as it stands", async () => {
    await adoptReceiverPictures();

    expect(user(HOLDER).picture?.setAt).toBe(5);
  });

  test("is let go on the receiver as the account, every one of its numbers, and nothing an agent or a room holds", async () => {
    await adoptReceiverPictures();

    expect(drops().sort()).toEqual(
      [
        [`/avatars/person/${BARE_OLDER}`, String(BARE), "member"],
        [`/avatars/person/${BARE_NEWER}`, String(BARE), "member"],
        [`/avatars/person/${HOLDERS}`, String(HOLDER), "member"]
      ].sort()
    );
    expect(kept.find((row) => row.kind === "person" && row.id === AGENTS)?.set).toBe(true);
  });

  test("is moved once: a second pass finds none left and asks nothing", async () => {
    await adoptReceiverPictures();
    receiver.asked.length = 0;

    expect(await adoptReceiverPictures()).toEqual({ adopted: 0, failed: 0 });
    expect(drops()).toEqual([]);
  });

  test("the receiver cannot serve stays on the receiver, counted as failed, and is not let go", async () => {
    kept.push({ kind: "person", id: LOSTS, takenAt: 500, set: true });

    expect(await adoptReceiverPictures()).toEqual({ adopted: 1, failed: 1 });
    expect(user(LOST).picture).toBeUndefined();
    expect(drops().map(([path]) => path)).not.toContain(`/avatars/person/${LOSTS}`);
  });
});
