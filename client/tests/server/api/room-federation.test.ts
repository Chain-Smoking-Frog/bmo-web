import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { scratchWebDatabase } from "../../support/web-database";

import type { RoomFederation } from "../../../apps/web/shared/types";

// A shared room read and changed by the signed-in account: each act reaches the receiver as that account's, named in
// `Owner-Key` and in `by` where the act has a body.

const ACCOUNT = 3;
const ROOM = -51;
const USER = "@4:server-b";

const receiver = standIn(
  "RECEIVER",
  (one) => {
    const path = one.path.split("?")[0] ?? "";

    if (path === "/rooms") return answer({ items: [{ id: ROOM, title: null, privateOf: null, senders: [] }], more: false });
    if (path === `/accounts/${ACCOUNT}/rooms`) return answer({ rooms: [ROOM] });
    if (path === `/rooms/${ROOM}`) return answer({ id: ROOM, title: null, privateOf: null, senders: [] });
    if (path === `/supervisors/u${ACCOUNT}/rooms`) return answer({ items: [], more: false });
    if (path === `/rooms/${ROOM}/federation`) {
      return answer({ room: "!room", server: "server-a", owner: USER, admins: [], members: [], settings: {}, transfer: null, succession: {}, servers: [], behind: [] });
    }
    if (path === `/rooms/${ROOM}/federation/kicks`) return answer({ code: "federation-denied", error: "Denied." }, 403);
    if (path.startsWith(`/rooms/${ROOM}/federation/`)) return new Response(null, { status: 204 });

    return answer({ code: "failed", error: "Not served here." }, 500);
  },
  { headers: true }
);

standIn("AGENCY", () => answer({ items: [] }));
standIn("WEB_SERVER", (one) => {
  if (one.path === "/relations/check") return answer({ allowed: false });

  return answer({ user: String(ACCOUNT), name: "account-3", fullName: "", administrator: false, senders: [] });
});

await scratchWebDatabase();

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession", "signedInUser"]);
globals.requireUserSession = async () => ({ user: { name: "account-3", id: ACCOUNT }, sid: "bmo.sid=shared", administrator: false });
globals.signedInUser = (await import("../../../apps/web/server/utils/accounts")).signedInUser;

const view = await routeOf<RoomFederation>(import("../../../apps/web/server/api/rooms/[chatId]/federation.get"));
const appoint = await routeOf<null>(import("../../../apps/web/server/api/rooms/[chatId]/federation/admins/[user].put"));
const dismiss = await routeOf<null>(import("../../../apps/web/server/api/rooms/[chatId]/federation/admins/[user].delete"));
const grant = await routeOf<null>(import("../../../apps/web/server/api/rooms/[chatId]/federation/grants/[user].put"));
const kick = await routeOf<null>(import("../../../apps/web/server/api/rooms/[chatId]/federation/kicks.post"));
const settings = await routeOf<null>(import("../../../apps/web/server/api/rooms/[chatId]/federation/settings.put"));

const params = { chatId: String(ROOM), user: USER };
const last = () => {
  const one = receiver.asked.at(-1)!;

  return { method: one.method, path: decodeURIComponent(one.path), body: one.body, key: one.headers?.["owner-key"] };
};

describe("a shared room's routes", () => {
  test("read it with the reader's own user id there", async () => {
    expect((await asked(view, { params })).answer).toMatchObject({ me: `@${ACCOUNT}:server-a`, owner: USER });
  });

  test("hand each change on as the signed-in account's", async () => {
    const at = `/rooms/${ROOM}/federation`;

    await asked(appoint, { params });
    expect(last()).toEqual({ method: "PUT", path: `${at}/admins/${USER}`, body: { by: ACCOUNT }, key: String(ACCOUNT) });
    await asked(dismiss, { params });
    expect(last()).toEqual({ method: "DELETE", path: `${at}/admins/${USER}`, body: null, key: String(ACCOUNT) });
    await asked(grant, { params, body: { permissions: ["read"], by: 99 } });
    expect(last()).toEqual({ method: "PUT", path: `${at}/grants/${USER}`, body: { permissions: ["read"], by: ACCOUNT }, key: String(ACCOUNT) });
    await asked(settings, { params, body: { history_visible: false, by: 99 } });
    expect(last()).toEqual({ method: "PUT", path: `${at}/settings`, body: { history_visible: false, by: ACCOUNT }, key: String(ACCOUNT) });
  });

  test("answer the room's refusal as one", async () => {
    expect((await asked(kick, { params, body: { user: USER } })).status).toBe(403);
  });
});
