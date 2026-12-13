import { beforeEach, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { globalsRestoredAfter } from "../../support/globals";
import { answer, standIn } from "../../support/units";

import type { SupervisorAccountsView } from "../../../apps/web/shared/axes";

// A supervisor's bot accounts as its settings read and change them (docs/web.md, the supervisor's bot accounts; the
// agency's docs/supervisors.md, 「Its accounts on chat services」): one row to each chat service the receiver lists,
// then one to each service the supervisor holds an account on that it does not; the value an account signs in with
// kept as a saved secret of the signed-in person's own space and the agency handed where it stands, never the value,
// which no answer carries; and a supervisor of another account answered as absent.

const MEMBER = 7;
const OWN = `u${MEMBER}`;

const VALUE = "100:a value no answer carries";

const accounts = standIn("WEB_SERVER", (call) => {
  // The member is a platform administrator while the test says so.
  if (call.path === "/relations/check") return answer({ allowed: administrator });
  if (/^\/users\/[^/]+\/sections/.test(call.path)) return answer({ sections: [{ section: "supervisors", read: true, write: true }] });
  if (call.method === "PUT" && /^\/users\/[^/]+\/secrets\//.test(call.path)) return answer({ name: decodeURIComponent(call.path.split("/")[4]!.split("?")[0]!), bytes: 10, changedAt: "2026-01-01T00:00:00Z" });

  return answer({ code: "not-found", error: "no such route" }, 404);
});

let receiverDown = false;

standIn("RECEIVER", (call) => {
  if (call.path === "/providers" && !receiverDown) return answer({ items: [{ key: "service-a", label: "Service A", can: [], fileBytes: null, listsContacts: false, listsRooms: false, roomModes: [] }, { key: "service-b", label: "Service B", can: [], fileBytes: null, listsContacts: false, listsRooms: false, roomModes: [] }] });

  return answer({ code: "failed", error: "Not served here." }, 500);
});

// The accounts the agency holds for the member's own supervisor, changed as the calls ask.
let held: { service: string; number: string; secret: string }[] = [];

const agency = standIn("AGENCY", (call) => {
  const path = call.path.split("?")[0] ?? "";
  const one = /^\/supervisors\/[^/]+\/accounts\/([^/]+)$/.exec(path);

  if (path === "/supervisors") return answer({ items: [{ name: OWN, ownerAccount: MEMBER }, { name: "u5", ownerAccount: 5 }], more: false });
  if (path === `/supervisors/${OWN}/accounts`) return answer({ items: held });
  if (one !== null) {
    const service = decodeURIComponent(one[1]!);
    const body = (call.body ?? {}) as Record<string, string>;

    if (body.number === "bad") return answer({ code: "bad-request", error: "number: a line break.", field: "number" }, 400);
    if (call.method === "PUT") held = [...held.filter((account) => account.service !== service), { service, number: body.number!, secret: body.secret! }];
    if (call.method === "PATCH") held = held.map((account) => (account.service === service ? { ...account, ...body } : account));
    if (call.method === "DELETE") held = held.filter((account) => account.service !== service);

    return call.method === "DELETE" ? answer({ supervisor: OWN, service }) : answer({ service, ...held.find((account) => account.service === service) });
  }

  return answer({ code: "not-found", error: "no such route" }, 404);
});

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession"]);
let administrator = false;

// A session of its own for each standing, so the standing held for a session is never the other's.
globals.requireUserSession = async () => ({ user: { name: "member", id: MEMBER }, sid: administrator ? "bmo.sid=member-administrator" : "bmo.sid=member" });

const list = await routeOf<SupervisorAccountsView>(import("../../../apps/web/server/api/supervisors/[name]/accounts.get"));
const stand = await routeOf<SupervisorAccountsView>(import("../../../apps/web/server/api/supervisors/[name]/accounts/[service].put"));
const change = await routeOf<SupervisorAccountsView>(import("../../../apps/web/server/api/supervisors/[name]/accounts/[service].patch"));
const remove = await routeOf<SupervisorAccountsView>(import("../../../apps/web/server/api/supervisors/[name]/accounts/[service].delete"));
const { chatRoadName } = await import("../../../apps/web/server/utils/receiver");

// The calls made on the supervisor's accounts, past asking whose supervisor it is.
const accountCalls = () => agency.asked.filter((call) => call.path.includes("/accounts")).map((call) => ({ method: call.method, path: call.path, body: call.body }));

// The values written into the secret store: the space's user, the name and what was sent.
const secretWrites = () => accounts.asked.filter((call) => call.method === "PUT" && call.path.includes("/secrets/")).map((call) => ({ path: call.path.split("?")[0], body: call.body }));

beforeEach(() => {
  held = [];
  receiverDown = false;
  administrator = false;
  agency.asked.length = 0;
  accounts.asked.length = 0;
});

describe("a supervisor's bot accounts", () => {
  test("stand one row to each chat service the receiver lists, then one to each held service it does not", async () => {
    held = [{ service: "service-b", number: "100", secret: "secret-b" }, { service: "service-gone", number: "200", secret: "secret-c" }];

    const got = await asked(list, { params: { name: OWN } });

    expect(got.answer).toEqual({
      items: [
        { service: "service-a", label: chatRoadName("service-a"), account: null },
        { service: "service-b", label: chatRoadName("service-b"), account: { number: "100" } },
        { service: "service-gone", label: chatRoadName("service-gone"), account: { number: "200" } }
      ]
    });
  });

  test("still stand the held ones where the receiver cannot be read", async () => {
    held = [{ service: "service-b", number: "100", secret: "secret-b" }];
    receiverDown = true;

    expect((await asked(list, { params: { name: OWN } })).answer?.items.map((row) => row.service)).toEqual(["service-b"]);
  });

  test("are stood whole with the value kept in the member's own space, changed by the fields named and removed", async () => {
    const stood = await asked(stand, { params: { name: OWN, service: "service-a" }, body: { number: " 100 ", value: ` ${VALUE}\n` } });

    expect(stood.answer?.items[0]).toEqual({ service: "service-a", label: chatRoadName("service-a"), account: { number: "100" } });

    const renumbered = await asked(change, { params: { name: OWN, service: "service-a" }, body: { number: "101" } });

    expect(renumbered.answer?.items[0]?.account).toEqual({ number: "101" });

    await asked(change, { params: { name: OWN, service: "service-a" }, body: { value: VALUE } });

    const removed = await asked(remove, { params: { name: OWN, service: "service-a" } });

    expect(removed.answer?.items[0]?.account).toBeNull();

    const address = `users/${MEMBER}/bot.${OWN}.service-a`;

    expect(accountCalls().filter((call) => call.method !== "GET")).toEqual([
      { method: "PUT", path: `/supervisors/${OWN}/accounts/service-a`, body: { number: "100", secret: address } },
      { method: "PATCH", path: `/supervisors/${OWN}/accounts/service-a`, body: { number: "101" } },
      { method: "PATCH", path: `/supervisors/${OWN}/accounts/service-a`, body: { secret: address } },
      { method: "DELETE", path: `/supervisors/${OWN}/accounts/service-a`, body: null }
    ]);
    expect(secretWrites()).toEqual([
      { path: `/users/${MEMBER}/secrets/bot.${OWN}.service-a`, body: { value: VALUE, encoding: "text", replace: true, fields: false } },
      { path: `/users/${MEMBER}/secrets/bot.${OWN}.service-a`, body: { value: VALUE, encoding: "text", replace: true, fields: false } }
    ]);
    expect(JSON.stringify([stood, renumbered, removed])).not.toContain(VALUE);
  });

  test("hand the agency the value's name alone where an administrator keeps it in the platform's space", async () => {
    administrator = true;

    await asked(stand, { params: { name: OWN, service: "service-a" }, body: { number: "100", value: VALUE } });

    expect(accountCalls().find((call) => call.method === "PUT")?.body).toEqual({ number: "100", secret: `bot.${OWN}.service-a` });
  });

  test("refuse a stand naming one field, a change naming none, or a value empty or of two lines, asking nothing", async () => {
    expect(await asked(stand, { params: { name: OWN, service: "service-a" }, body: { number: "100" } })).toMatchObject({ status: 400, message: wording("common.error.bad_action") });
    expect(await asked(change, { params: { name: OWN, service: "service-a" }, body: {} })).toMatchObject({ status: 400 });
    expect(await asked(change, { params: { name: OWN, service: "service-a" }, body: { number: 100 } })).toMatchObject({ status: 400 });
    expect(await asked(change, { params: { name: OWN, service: "service-a" }, body: { value: " " } })).toMatchObject({ status: 400, message: wording("agents.error.bot_account_value_needed"), data: { field: "value" } });
    expect(await asked(stand, { params: { name: OWN, service: "service-a" }, body: { number: "100", value: "a\nb" } })).toMatchObject({ status: 400, data: { field: "value" } });
    expect(accountCalls()).toEqual([]);
    expect(secretWrites()).toEqual([]);
  });

  test("say a field the agency refuses under that field", async () => {
    expect(await asked(stand, { params: { name: OWN, service: "service-a" }, body: { number: "bad", value: VALUE } })).toMatchObject({ status: 400, data: { field: "number" } });
  });

  test("answer another account's supervisor as absent, asking nothing of its accounts", async () => {
    for (const [route, body] of [[list, undefined], [stand, { number: "1", value: VALUE }], [change, { number: "1" }], [remove, undefined]] as const) {
      expect((await asked(route, { params: { name: "u5", service: "service-a" }, ...(body === undefined ? {} : { body }) })).status).toBe(404);
    }

    expect(accountCalls()).toEqual([]);
    expect(secretWrites()).toEqual([]);
  });
});
