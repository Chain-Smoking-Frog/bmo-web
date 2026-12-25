import { beforeEach, describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn, standInSlot } from "../../support/units";

// The registration routes of a live talk's speech services (docs/web.md, 「Live talk」): whose the call is by its
// scope, the key written to the secret store alone, and what stays where one step fails.

const ADMINISTRATOR = 1;
const MEMBER = 2;

const made = { id: 9, kind: "hearing", provider: "custom", label: "test ear", model: "model-a", mine: true, keyName: "voice-service-9.key", keyHeld: false };

let secretStatus = 200;
let kept = true;

const store = standIn(
  "WEB_SERVER",
  (one) => {
    if (one.path === "/relations/check") return answer({ allowed: one.body?.subject === `user:${ADMINISTRATOR}` });
    if (one.path.endsWith("/sections")) return answer({ sections: [] });
    if (secretStatus !== 200) return answer({ code: "no-secret-store", error: "No store." }, secretStatus);
    if (one.method === "DELETE") return new Response(null, { status: 204 });

    return answer({ name: "voice-service-9.key", bytes: 1, changedAt: 1 });
  },
  { headers: true }
);

const voice = standInSlot(
  "receiver/speech",
  (one) => {
    const path = one.path.split("?")[0];

    if (path === "/speech-services/tests") return answer({ code: "service-key-refused", error: "test ear: said no" }, 502);
    if (one.method === "DELETE") return new Response(null, { status: 204 });
    if (one.method === "GET") return answer({ items: [{ ...made, keyHeld: kept }], more: false });

    return answer(made, one.method === "POST" ? 201 : 200);
  },
  { headers: true }
);

standIn("AGENCY", () => answer({ items: [{ name: "u2", label: "Agent B", ownerAccount: MEMBER }], more: false }));

let signed = ADMINISTRATOR;
const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession"]);
globals.requireUserSession = async () => ({ user: { name: `tester-${signed}`, id: signed }, sid: `bmo.sid=speech-${signed}` });

type Route = Awaited<ReturnType<typeof routeOf>>;

const add: Route = await routeOf(import("../../../apps/web/server/api/speech-services/index.post"));
const change: Route = await routeOf(import("../../../apps/web/server/api/speech-services/[id].patch"));
const drop: Route = await routeOf(import("../../../apps/web/server/api/speech-services/[id].delete"));
const trial: Route = await routeOf(import("../../../apps/web/server/api/speech-services/tests.post"));
const list: Route = await routeOf(import("../../../apps/web/server/api/speech-services/index.get"));

const choices: Route = await routeOf(import("../../../apps/web/server/api/supervisors/[name]/speech-services.get"));

const registration = { kind: "hearing", provider: "custom", label: "test ear", address: "https://speech.example", model: "model-a" };
const secrets = () => store.asked.filter((one) => one.path.includes("/secrets/")).map((one) => [one.method, one.path, one.body?.value ?? null]);
const called = () => voice.asked.map((one) => [one.method, one.path, one.headers?.["owner-key"] ?? null]);

beforeEach(() => {
  signed = ADMINISTRATOR;
  secretStatus = 200;
  kept = true;
  voice.asked.length = 0;
  store.asked.length = 0;
});

describe("a speech service", () => {
  test("of a person's own is added under their key, whose value goes to their own folder alone", async () => {
    signed = MEMBER;

    const added = await asked(add, { query: { scope: "me" }, body: { ...registration, key: " test-key ", other: 1 } });

    expect(added.answer).toEqual({ ...made, keyHeld: true });
    expect(called()).toEqual([["POST", "/speech-services", String(MEMBER)]]);
    expect(voice.asked[0]!.body).toEqual(registration);
    expect(secrets()).toEqual([["PUT", `/users/${MEMBER}/secrets/voice-service-9.key?own=true`, "test-key"]]);
  });

  test("of the platform names no person, keeps its key in the platform's space and is the administrator's alone", async () => {
    await asked(add, { query: { scope: "platform" }, body: { ...registration, key: "test-key" } });

    expect(called()).toEqual([["POST", "/speech-services", null]]);
    expect(secrets()).toEqual([["PUT", `/users/${ADMINISTRATOR}/secrets/voice-service-9.key`, "test-key"]]);

    signed = MEMBER;
    voice.asked.length = 0;

    expect((await asked(list, { query: { scope: "platform" } })).status).toBeGreaterThanOrEqual(403);
    expect(voice.asked).toEqual([]);
  });

  test("whose key is not kept does not stay", async () => {
    secretStatus = 503;

    expect((await asked(add, { query: { scope: "me" }, body: { ...registration, key: "test-key" } })).status).not.toBe(200);
    expect(called().map(([method, path]) => [method, path])).toEqual([["POST", "/speech-services"], ["DELETE", "/speech-services/9"]]);
  });

  test("changed with no key typed keeps the one it has", async () => {
    await asked(change, { query: { scope: "me" }, params: { id: "9" }, body: { label: "test ear", key: "" } });

    expect(voice.asked[0]!.body).toEqual({ label: "test ear" });
    expect(secrets()).toEqual([]);
  });

  test("is deleted before its key is, and one with no key has none to delete", async () => {
    await asked(drop, { query: { scope: "me" }, params: { id: "9" } });

    expect(called().map(([method]) => method)).toEqual(["GET", "DELETE"]);
    expect(secrets()).toEqual([["DELETE", `/users/${ADMINISTRATOR}/secrets/voice-service-9.key?own=true`, null]]);

    kept = false;
    store.asked.length = 0;
    await asked(drop, { query: { scope: "me" }, params: { id: "9" } });

    expect(secrets()).toEqual([]);
    expect((await asked(drop, { query: { scope: "me" }, params: { id: "8" } })).status).toBe(404);
  });

  test("that fails its trial says why by the engine's code", async () => {
    const tried = await asked(trial, { query: { scope: "me" }, body: { ...registration, sound: "AAAA" } });

    expect(tried.status).toBe(502);
    expect(tried.data).toMatchObject({ code: "service-key-refused" });
    expect(tried.message).toContain("test ear: said no");
  });

  test("is offered to a supervisor's talk from its owner's registrations, to the owner and the administrator alone", async () => {
    for (const [who, status] of [[MEMBER, 200], [ADMINISTRATOR, 200], [7, 404]] as const) {
      signed = who;
      voice.asked.length = 0;

      expect((await asked(choices, { params: { name: "u2" } })).status).toBe(status);
      expect(called().map((one) => one[2])).toEqual(status === 200 ? [String(MEMBER)] : []);
    }
  });
});
