import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { join } from "node:path";

import { scratchWebDatabase } from "../../support/web-database";

import type { JobQuestion } from "../../../apps/web/shared/types";

// Which devices a notification reaches (docs/web.md, 「Notifications」): a device stores the kinds it
// refused, so a kind added after it subscribed reaches it; the account screen's test reaches every device
// of that account whatever it switched off.

await scratchWebDatabase();

const { useWebSql } = await import("../../../apps/web/server/utils/db");
const { askedKinds, deviceHears, devicesOf, devicesToRing, pushEndpointAllowed, receivedKinds, refusedKinds, ring, ringAccount, ringEach, saveDevice } = await import("../../../apps/web/server/utils/push");
const { QuestionRinger } = await import("../../../apps/web/server/utils/pushnews");
const { QuestionTies } = await import("../../../apps/web/server/utils/question-tie");
const { newDevicePushKinds } = await import("../../../apps/web/shared/config");

// The library `push.ts` sends through, resolved as the console resolves it.
const { default: webpush } = (await import(Bun.resolveSync("web-push", join(import.meta.dir, "../../../apps/web")))) as {
  default: {
    generateVAPIDKeys: () => { publicKey: string; privateKey: string };
    sendNotification: (subscription: { endpoint: string }, body: string, options?: { TTL?: number; timeout?: number }) => Promise<unknown>;
  };
};

(globalThis as Record<string, unknown>).useWebSql = useWebSql;

// Four devices, each with the kinds it refused: one refusing two kinds, one refusing nothing, one refusing
// every kind it was offered when it subscribed, and another account's.
for (const [endpoint, user, refused, at] of [
  ["https://push/phone", "owner", "report,mother", 1],
  ["https://push/desk", "owner", "", 2],
  ["https://push/quiet", "owner", "question,report,mother", 3],
  ["https://push/other", "guest", "question,report", 4]
] as const) {
  await useWebSql().run(
    "INSERT INTO web_push_devices (endpoint, user_name, p256dh, auth, kinds, refused, created_at) VALUES ($1, $2, 'k', 'a', '', $3, $4)",
    endpoint,
    user,
    refused,
    at
  );
}

const endpoints = (rows: { endpoint: string }[]) => rows.map((row) => row.endpoint).sort();

test("a device hears every kind it has not refused, a kind added since it subscribed among them", async () => {
  // A refusal of a kind since retired is no longer named, and the room kind came after all of them.
  expect((await devicesOf("owner")).map((device) => device.kinds)).toEqual([["question", "room", "mail", "system"], ["question", "room", "mail", "system"], ["room", "mail", "system"]]);
});

test("a kind reaches every device that has not refused it", async () => {
  expect(endpoints(await devicesToRing({ kind: "mail" }))).toEqual(["https://push/desk", "https://push/other", "https://push/phone", "https://push/quiet"]);
  expect(endpoints(await devicesToRing({ kind: "question" }))).toEqual(["https://push/desk", "https://push/phone"]);
  expect(deviceHears("mail,report", { kind: "mail" })).toBe(false);
  expect(deviceHears("mail,weather", { kind: "question" })).toBe(true);
});

test("the test ring reaches every device of the account and no other, whatever they refused", async () => {
  expect(endpoints(await devicesToRing({ kind: "test" }, "owner"))).toEqual(["https://push/desk", "https://push/phone", "https://push/quiet"]);
  expect(await devicesToRing({ kind: "test" })).toEqual([]);
  expect(deviceHears("question,report,room,mail", { kind: "test" })).toBe(true);
});

test("a device saying what it wants is stored as what it refuses", async () => {
  await saveDevice({ user: "owner", endpoint: "https://push/phone", p256dh: "k", auth: "a", kinds: ["mail", "room", "system"], now: 5 });

  expect(await useWebSql().get("SELECT refused FROM web_push_devices WHERE endpoint = $1", "https://push/phone")).toEqual({ refused: "question" });
  expect((await devicesOf("owner"))[0]!.kinds).toEqual(["room", "mail", "system"]);
});

test("a subscription another account holds is not moved to the one asking, and stays as it was", async () => {
  expect(await saveDevice({ user: "owner", endpoint: "https://push/other", p256dh: "k2", auth: "a2", kinds: [], now: 6 })).toBe(false);

  expect(await useWebSql().get("SELECT user_name AS user, p256dh, refused FROM web_push_devices WHERE endpoint = $1", "https://push/other")).toEqual({ user: "guest", p256dh: "k", refused: "question,report" });
  expect(await saveDevice({ user: "guest", endpoint: "https://push/other", p256dh: "k3", auth: "a3", kinds: ["mail"], now: 7 })).toBe(true);
  expect(await saveDevice({ user: "owner", endpoint: "https://push/new", p256dh: "k", auth: "a", kinds: ["mail"], now: 8 })).toBe(true);
});

test("an endpoint is a push service's address on the open internet", () => {
  // The addresses of private networks and the address with a user in it are put together as the test runs, so no
  // tracked file holds one; the public ones are the documentation ranges.
  const dotted = (...parts: number[]) => parts.join(".");
  const grouped = (...groups: string[]) => `[${groups.join(":")}]`;

  for (const endpoint of [
    "https://push.example.com/send/abc",
    "https://updates.push.example.net/wpush/v2/abc",
    "https://web.push.example.org/abc",
    `https://${dotted(203, 0, 113, 7)}/push`,
    `https://${grouped("2001", "db8", "", "1")}/push`
  ]) {
    expect(pushEndpointAllowed(endpoint)).toBe(true);
  }

  for (const endpoint of [
    "http://push.example.com/send/abc",
    "ftp://push.example.com/x",
    "not an address",
    ["https://user:pass", "push.example.com/x"].join("@"),
    "https://localhost/x",
    "https://localhost./x",
    "https://printer.localhost/x",
    "https://nas.local/x",
    "https://metadata.google.internal/x",
    "https://router.home.arpa/x",
    "https://intranet/x",
    "https://127.0.0.1:3000/x",
    "https://0x7f.1/x",
    `https://${dotted(10, 1, 2, 3)}/x`,
    `https://${dotted(172, 16, 0, 1)}/x`,
    `https://${dotted(172, 31, 255, 255)}/x`,
    `https://${dotted(192, 168, 0, 1)}/x`,
    `https://${dotted(169, 254, 169, 254)}/latest/meta-data`,
    `https://${dotted(100, 64, 0, 1)}/x`,
    "https://0.0.0.0/x",
    `https://${dotted(224, 0, 0, 1)}/x`,
    "https://[::1]/x",
    "https://[::]/x",
    `https://${grouped("fd00", "", "1")}/x`,
    `https://${grouped("fe80", "", "1")}/x`,
    "https://[::ffff:127.0.0.1]/x",
    `https://${grouped("ff02", "", "1")}/x`
  ]) {
    expect(pushEndpointAllowed(endpoint)).toBe(false);
  }

  expect(pushEndpointAllowed(`https://${dotted(172, 32, 0, 1)}/x`)).toBe(true);
});

test("the kinds asked for, heard and refused", () => {
  expect(askedKinds(undefined)).toEqual(newDevicePushKinds());
  expect(newDevicePushKinds()).toEqual(["question", "room", "mail", "system"]);
  expect(askedKinds(["mail", "weather", "mail"])).toEqual(["mail"]);
  expect(receivedKinds(["question", "mail"])).toEqual(["room", "system"]);
  expect(refusedKinds(["question", "mail"])).toEqual(["room", "system"]);
});

describe("sending a notification", () => {
  const VAPID = ["BMO_VAPID_PUBLIC_KEY", "BMO_VAPID_PRIVATE_KEY", "BMO_VAPID_SUBJECT"] as const;
  const before = VAPID.map((name) => process.env[name]);
  const sending = spyOn(webpush, "sendNotification");

  beforeAll(() => {
    const keys = webpush.generateVAPIDKeys();

    process.env.BMO_VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.BMO_VAPID_PRIVATE_KEY = keys.privateKey;
    process.env.BMO_VAPID_SUBJECT = "mailto:tester@example.com";
  });

  beforeEach(() => {
    sending.mockReset();
    sending.mockResolvedValue({ statusCode: 201 });
  });

  afterAll(() => {
    sending.mockRestore();
    VAPID.forEach((name, at) => {
      const held = before[at];

      if (held === undefined) delete process.env[name];
      else process.env[name] = held;
    });
  });

  test("a time to live reaches the push service alone, and one without it is left to the service's own", async () => {
    const payload = { kind: "mail", title: "a mail", body: "a line", url: "/", tag: "mail:1" } as const;
    const toGuest = async (user: string) => user === "guest";

    expect(await ring(payload, new Set(), toGuest, 600)).toEqual({ sent: 1, gone: 0 });
    expect(await ring(payload, new Set(), toGuest)).toEqual({ sent: 1, gone: 0 });
    expect(sending.mock.calls.map(([, body, options]) => [JSON.parse(body), options])).toEqual([
      [payload, { TTL: 600, timeout: 10_000 }],
      [payload, { timeout: 10_000 }]
    ]);
  });

  // The devices that hear mail, one of them on a push service that never answers.
  const SILENT = "https://push/phone";
  const news = (tag: string) => ({ kind: "mail", title: "a mail", body: "a line", url: "/", tag }) as const;
  const ownerAlone = async (user: string) => user === "owner";

  function neverAnswering(silent: (endpoint: string, body: string) => boolean): void {
    sending.mockImplementation(async ({ endpoint }, body) => (silent(endpoint, body) ? await new Promise(() => {}) : { statusCode: 201 }));
  }

  test("a push service that never answers holds back no other device, and its device is kept", async () => {
    neverAnswering((endpoint) => endpoint === SILENT);

    const rung = await ringEach("mail", () => news("mail:2"), { hears: ownerAlone, limitMs: 20 });

    expect(rung).toEqual({ reached: new Set(["https://push/desk", "https://push/new", "https://push/quiet"]), gone: 0 });
    expect(endpoints(await devicesOf("owner"))).toContain(SILENT);
  });

  test("each device is sent its own notification, and one given none is sent nothing", async () => {
    const own: Record<string, ReturnType<typeof news>> = { "https://push/desk": news("mail:desk"), "https://push/new": news("mail:new") };
    const rung = await ringEach("mail", (endpoint) => own[endpoint] ?? null, { hears: ownerAlone });

    expect(Object.fromEntries(sending.mock.calls.map(([to, body]) => [to.endpoint, JSON.parse(body)]))).toEqual(own);
    expect(rung.reached).toEqual(new Set(Object.keys(own)));
  });

  test("the account's test ring answers counts and names no device", async () => {
    expect(await ringAccount("guest", { ...news("push-test"), kind: "test" })).toEqual({ sent: 1, gone: 0 });
  });

  test("a question whose sending never ends leaves the next one ringing", async () => {
    neverAnswering((_, body) => JSON.parse(body).tag === "question:1");

    const asked: number[] = [];
    const rings = new Map<string, number>();
    const bothRang = Promise.withResolvers<void>();
    const ringer = new QuestionRinger({
      base: "/",
      read: async () => asked.map((id) => ({
        question: { id, todoId: 0, question: "which one?", settledAt: null, dueAt: null, pausedLeft: null } as JobQuestion,
        addressee: null,
        putAt: 1,
        told: { room: null, notice: null, createdAt: 1 }
      })),
      item: async () => ({ title: "", labels: {} }),
      logins: async () => ["owner"],
      hearer: async () => ({ room: null, board: null }),
      lookingAt: () => new Set(),
      ring: async (payloadFor, login, ttl) => {
        const { reached } = await ringEach("question", payloadFor, { hears: async (user) => user === login, ttl, limitMs: 20 });

        rings.set(payloadFor("").tag, reached.size);
        if (rings.size === 2) bothRang.resolve();

        return reached;
      },
      ties: new QuestionTies({
        message: async () => ({ round: null, sentAt: 0 }),
        instruction: async () => null,
        opened: async () => null,
        failed: () => {}
      }),
      now: () => 0,
      later: () => () => {},
      failed: (error) => {
        throw error;
      }
    });

    asked.push(1);
    await ringer.heard();
    asked.push(2);
    await ringer.heard();
    await bothRang.promise;

    expect(rings).toEqual(new Map([["question:1", 0], ["question:2", 1]]));
  });
});
