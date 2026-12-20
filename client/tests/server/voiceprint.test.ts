import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../support/globals";
import { asked, routeOf } from "../support/nitro";
import { answer, standIn } from "../support/units";

import { VOICE_CONSENT_VERSION } from "../../apps/web/shared/voiceprint";

import type { VoicePrint } from "../../apps/web/shared/types";

// The signed-in account's voice print (docs/web.md, 「Settings」, the voice section): kept under the account's own
// number and no other, only under the consent text's current version, read back without the print, and deletable.

let user: { id: number | null; name: string } = { id: 7, name: "tester" };
let kept = false;

const voice = standIn("VOICE", (one) => {
  const [path] = one.path.split("?");

  if (path !== "/voiceprints/7") return answer({ code: "not-found", error: "No such print." }, 404);
  if (one.method === "PUT") {
    kept = true;

    return answer({ key: "7", model: "m", seconds: 20, consentedAt: 1_790_000_000_000 });
  }
  if (one.method === "DELETE") {
    if (!kept) return answer({ code: "not-found", error: "No print." }, 404);
    kept = false;

    return new Response(null, { status: 204 });
  }

  return kept ? answer({ key: "7", model: "m", seconds: 20, consentedAt: 1_790_000_000_000 }) : answer({ code: "not-found", error: "No print." }, 404);
});

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => ({ user, sid: "bmo.sid=tester" });
globals.signedInUser = async () => ({ ...user, administrator: false });

const read = await routeOf<VoicePrint>(import("../../apps/web/server/api/account/voiceprint.get"));
const write = await routeOf<VoicePrint>(import("../../apps/web/server/api/account/voiceprint.put"));
const drop = await routeOf<VoicePrint>(import("../../apps/web/server/api/account/voiceprint.delete"));

const sound = new Uint8Array([1, 2, 3, 4]);

describe("the voice print routes", () => {
  test("register under the signed-in account's own number, read back, and delete", async () => {
    expect((await asked(read, {})).answer).toEqual({ registered: false, seconds: null, consentedAt: null });

    const saved = await asked(write, { query: { consent: VOICE_CONSENT_VERSION }, rawBody: sound });

    expect(saved.answer).toEqual({ registered: true, seconds: 20, consentedAt: 1_790_000_000_000 });
    expect(voice.asked.at(-1)?.path).toBe(`/voiceprints/7?consent=${VOICE_CONSENT_VERSION}`);
    expect((await asked(read, {})).answer?.registered).toBe(true);
    expect((await asked(drop, {})).answer).toEqual({ registered: false, seconds: null, consentedAt: null });
    expect((await asked(read, {})).answer?.registered).toBe(false);
  });

  test("take no key from the request", async () => {
    await asked(read, { query: { key: "8" }, params: { key: "8" } });

    expect(voice.asked.at(-1)?.path).toBe("/voiceprints/7");
  });

  test("refuse a registration without the current consent version, and keep nothing", async () => {
    const before = voice.asked.length;

    expect((await asked(write, { rawBody: sound })).status).toBe(400);
    expect((await asked(write, { query: { consent: "0" }, rawBody: sound })).status).toBe(400);
    expect((await asked(write, { query: { consent: VOICE_CONSENT_VERSION }, rawBody: new Uint8Array() })).status).toBe(400);
    expect(voice.asked.length).toBe(before);
  });

  test("refuse a session that names no account", async () => {
    user = { id: null, name: "console" };

    expect((await asked(read, {})).status).toBe(403);
    expect((await asked(drop, {})).status).toBe(403);
    user = { id: 7, name: "tester" };
  });
});
