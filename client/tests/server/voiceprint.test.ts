import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../support/globals";
import { asked, routeOf } from "../support/nitro";
import { answer, standIn } from "../support/units";

import type { VoicePrint } from "../../apps/web/shared/types";

// The signed-in account's saved voices (docs/web.md, 「Settings」, the voice section): listed and deleted on the
// receiver under the account's own number and no other.

let user: { id: number | null; name: string } = { id: 7, name: "tester" };
const own: VoicePrint = { key: "7", name: "tester", seconds: 20, consentedAt: 1_790_000_000_000 };
const guest: VoicePrint = { key: "sender:-92", name: "guest-a", seconds: 3, consentedAt: 1_790_000_000_001 };
let kept = [own, guest];

const receiver = standIn("RECEIVER", (one) => {
  if (one.method === "GET" && one.path === "/accounts/7/voices") return answer({ voices: kept });

  const key = decodeURIComponent(one.path.slice("/accounts/7/voices/".length));

  if (one.method !== "DELETE" || !kept.some((voice) => voice.key === key)) return answer({ code: "not-found", error: "No such voice." }, 404);

  kept = kept.filter((voice) => voice.key !== key);

  return new Response(null, { status: 204 });
});

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => ({ user, sid: "bmo.sid=tester" });
globals.signedInUser = async () => ({ ...user, administrator: false });

const read = await routeOf<VoicePrint[]>(import("../../apps/web/server/api/account/voiceprint.get"));
const drop = await routeOf<VoicePrint[]>(import("../../apps/web/server/api/account/voiceprint.delete"));

describe("the saved voice routes", () => {
  test("list the account's voices and delete one, a voice already gone being no failure", async () => {
    expect((await asked(read, {})).answer).toEqual([own, guest]);
    expect((await asked(drop, { query: { key: guest.key } })).answer).toEqual([own]);
    expect((await asked(drop, { query: { key: guest.key } })).answer).toEqual([own]);
  });

  test("take no account from the request", async () => {
    await asked(read, { query: { account: "8" }, params: { account: "8" } });

    expect(receiver.asked.at(-1)?.path).toBe("/accounts/7/voices");
  });

  test("refuse a delete naming no key or a dot segment, asking the receiver nothing", async () => {
    const before = receiver.asked.length;

    for (const key of [undefined, "", ".", ".."]) {
      expect((await asked(drop, { query: key === undefined ? {} : { key } })).status).toBe(400);
    }

    expect(receiver.asked.length).toBe(before);
  });

  test("refuse a session that names no account", async () => {
    user = { id: null, name: "console" };

    expect((await asked(read, {})).status).toBe(403);
    expect((await asked(drop, { query: { key: own.key } })).status).toBe(403);
    user = { id: 7, name: "tester" };
  });
});
