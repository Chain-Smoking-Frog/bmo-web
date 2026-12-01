import { beforeEach, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { globalsRestoredAfter } from "../../support/globals";
import { answer, standIn } from "../../support/units";

import type { SupervisorAccountsView } from "../../../apps/web/shared/axes";

// A supervisor's bot accounts as its settings read and change them (docs/web.md, the supervisor's bot accounts; the
// agency's docs/supervisors.md, 「Its accounts on chat services」): one row to each chat service the receiver lists,
// then one to each service the supervisor holds an account on that it does not; each change carried to the agency
// as written, and a supervisor of another account answered as absent.

const MEMBER = 7;
const OWN = `u${MEMBER}`;

standIn("WEB_SERVER", (call) => {
  if (/^\/users\/[^/]+\/sections/.test(call.path)) return answer({ sections: [{ section: "supervisors", read: true, write: true }] });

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
globals.requireUserSession = async () => ({ user: { name: "member", id: MEMBER }, sid: "bmo.sid=member", administrator: false });

const list = await routeOf<SupervisorAccountsView>("../../apps/web/server/api/supervisors/[name]/accounts.get");
const stand = await routeOf<SupervisorAccountsView>("../../apps/web/server/api/supervisors/[name]/accounts/[service].put");
const change = await routeOf<SupervisorAccountsView>("../../apps/web/server/api/supervisors/[name]/accounts/[service].patch");
const remove = await routeOf<SupervisorAccountsView>("../../apps/web/server/api/supervisors/[name]/accounts/[service].delete");
const { chatRoadName } = await import("../../../apps/web/server/utils/receiver");

// The calls made on the supervisor's accounts, past asking whose supervisor it is.
const accountCalls = () => agency.asked.filter((call) => call.path.includes("/accounts")).map((call) => ({ method: call.method, path: call.path, body: call.body }));

beforeEach(() => {
  held = [];
  receiverDown = false;
  agency.asked.length = 0;
});

describe("a supervisor's bot accounts", () => {
  test("stand one row to each chat service the receiver lists, then one to each held service it does not", async () => {
    held = [{ service: "service-b", number: "100", secret: "secret-b" }, { service: "service-gone", number: "200", secret: "secret-c" }];

    const got = await asked(list, { params: { name: OWN } });

    expect(got.answer).toEqual({
      items: [
        { service: "service-a", label: chatRoadName("service-a"), account: null },
        { service: "service-b", label: chatRoadName("service-b"), account: { number: "100", secret: "secret-b" } },
        { service: "service-gone", label: chatRoadName("service-gone"), account: { number: "200", secret: "secret-c" } }
      ]
    });
  });

  test("still stand the held ones where the receiver cannot be read", async () => {
    held = [{ service: "service-b", number: "100", secret: "secret-b" }];
    receiverDown = true;

    expect((await asked(list, { params: { name: OWN } })).answer?.items.map((row) => row.service)).toEqual(["service-b"]);
  });

  test("are stood whole, changed by the fields named and removed, each answered with the rows as they then stand", async () => {
    const stood = await asked(stand, { params: { name: OWN, service: "service-a" }, body: { number: " 100 ", secret: "secret-a" } });

    expect(stood.answer?.items[0]).toEqual({ service: "service-a", label: chatRoadName("service-a"), account: { number: "100", secret: "secret-a" } });

    const changed = await asked(change, { params: { name: OWN, service: "service-a" }, body: { secret: "secret-z" } });

    expect(changed.answer?.items[0]?.account).toEqual({ number: "100", secret: "secret-z" });

    const removed = await asked(remove, { params: { name: OWN, service: "service-a" } });

    expect(removed.answer?.items[0]?.account).toBeNull();
    expect(accountCalls().filter((call) => call.method !== "GET")).toEqual([
      { method: "PUT", path: `/supervisors/${OWN}/accounts/service-a`, body: { number: "100", secret: "secret-a" } },
      { method: "PATCH", path: `/supervisors/${OWN}/accounts/service-a`, body: { secret: "secret-z" } },
      { method: "DELETE", path: `/supervisors/${OWN}/accounts/service-a`, body: null }
    ]);
  });

  test("refuse a stand naming one field, or a change naming none, asking nothing of the agency", async () => {
    expect(await asked(stand, { params: { name: OWN, service: "service-a" }, body: { number: "100" } })).toMatchObject({ status: 400, message: wording("common.error.bad_action") });
    expect(await asked(change, { params: { name: OWN, service: "service-a" }, body: {} })).toMatchObject({ status: 400 });
    expect(await asked(change, { params: { name: OWN, service: "service-a" }, body: { number: 100 } })).toMatchObject({ status: 400 });
    expect(accountCalls()).toEqual([]);
  });

  test("say a field the agency refuses under that field", async () => {
    expect(await asked(stand, { params: { name: OWN, service: "service-a" }, body: { number: "bad", secret: "secret-a" } })).toMatchObject({ status: 400, data: { field: "number" } });
  });

  test("answer another account's supervisor as absent, asking nothing of its accounts", async () => {
    for (const [route, body] of [[list, undefined], [stand, { number: "1", secret: "s" }], [change, { number: "1" }], [remove, undefined]] as const) {
      expect((await asked(route, { params: { name: "u5", service: "service-a" }, ...(body === undefined ? {} : { body }) })).status).toBe(404);
    }

    expect(accountCalls()).toEqual([]);
  });
});
