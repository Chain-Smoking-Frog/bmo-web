import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

// A messenger account's sign-in is one person's own, never the platform's (docs/accounts.md, 「A person's messenger
// accounts」): the messengers section writes it, and reads whether it is kept, in the person's own folder of the
// secret store, a platform administrator's as anyone's, since a chat service reads it there alone.

const READER = 7;
const SECRET = "chat-b-sign-in";

const accounts = standIn("WEB_SERVER", (one) => {
  const path = one.path.split("?")[0] ?? "";

  if (path === `/users/${READER}/messengers`) {
    return answer({ items: [{ service: "chat-b", offered: true, account: { mode: "own" }, signIn: { secret: SECRET, fields: ["login", "code"] } }], nodes: [] });
  }
  if (path === `/users/${READER}/messengers/chat-b`) return answer({ service: "chat-b", account: { mode: "own" } });
  if (path === `/users/${READER}/secrets`) return answer({ secrets: [{ name: SECRET, bytes: 10, changedAt: 1 }] });
  if (path === `/users/${READER}/secrets/${SECRET}`) return answer({ name: SECRET, bytes: 10, changedAt: 1 }, 201);

  return answer({ code: "failed", error: "Not served here." }, 500);
});

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser"]);
globals.signedInUser = async () => ({ id: READER, name: "reader", administrator: true });

const list = await routeOf<{ items: { signIn?: { kept?: boolean } | null }[] }>(import("../../../apps/web/server/api/account/messengers.get"));
const set = await routeOf<{ ok: true }>(import("../../../apps/web/server/api/account/messengers/[service].put"));

const secretCalls = () => accounts.asked.filter((one) => one.path.includes("/secrets")).map((one) => [one.method, one.path]);

describe("a platform administrator's messenger sign-in", () => {
  test("is written into and read as kept from their own folder, never the platform's space", async () => {
    accounts.asked.length = 0;

    expect((await asked(set, { params: { service: "chat-b" }, body: { mode: "own", signIn: { login: "someone" } } })).status).toBe(200);
    expect((await list({})).items[0]?.signIn?.kept).toBe(true);
    expect(secretCalls()).toEqual([
      ["PUT", `/users/${READER}/secrets/${SECRET}?own=true`],
      ["GET", `/users/${READER}/secrets?own=true`]
    ]);
  });
});
