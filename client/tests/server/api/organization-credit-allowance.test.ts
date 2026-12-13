import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { CreditAllowanceView } from "../../../apps/web/shared/organisation-supply";
import type { RouteEvent } from "../../support/nitro";

// The monthly credit allowance (docs/web.md, 「System and organisation」, the policy tab and the people tab's supply
// pane; docs/accounts.md, 「How an order is resolved」): what the links above leave read off the chain's resolution,
// the link's own word off its entry, and a choice written on the chain as the amount it names, in the reader's name.

const UNIT = 21;
const COMPANY = 1;
const PERSON = 7;
const HEAD = "11";
const ADMIN = "1";

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser", "requireAdministrator"]);
let reader = HEAD;

globals.signedInUser = async () => ({ id: Number(reader), name: `member-${reader}`, administrator: false });
globals.requireAdministrator = async () => ({ id: Number(ADMIN), name: "admin", administrator: true });

const COMPANY_ROW = { id: COMPANY, name: "company" };
const personRow = {
  user: String(PERSON), login: "person-7", name: "Person 7", company: COMPANY_ROW, unit: COMPANY_ROW, head: false, administrator: false, state: "active",
  jobTitle: "", machine: null, madeAt: 1, lastSignInAt: null, path: [COMPANY_ROW], headOf: [], actingFor: [], posts: [], history: [], left: null, machineStanding: null
};

// The platform leaves 5,000 credits, the company 3,000, and the team says nothing of its own; the head and the
// administrator write every link, any other reader is refused.
const service = standIn(
  "WEB_SERVER",
  (call) => {
    const path = call.path.split("?")[0] ?? "";
    const key = call.headers?.["owner-key"];

    if (call.method === "GET" && path === "/chain/kinds/supply.credit-allowance/resolve") {
      const layers = [{ link: "platform", value: 5000 }, { link: `unit:${COMPANY}`, value: 3000 }, { link: `unit:${UNIT}`, value: "unlimited" }];

      return answer({ kind: "supply.credit-allowance", subject: call.path.includes("person=") ? `person:${PERSON}` : `unit:${UNIT}`, path: [], layers, value: 3000 });
    }

    if (path.startsWith("/chain/kinds/supply.credit-allowance/links/")) {
      if (key !== HEAD && key !== ADMIN) return answer({ code: "forbidden", error: "not a writer of the link" }, 403);

      const link = decodeURIComponent(path.split("/")[5] ?? "");

      return answer({ kind: "supply.credit-allowance", link, delegation: "inherit", rules: [], writable: true, ...(link === "platform" ? { value: 8000 } : {}) });
    }

    if (path === `/people/${PERSON}`) return answer(personRow);
    if (path === "/people/companies") return answer({ companies: [COMPANY_ROW] });
    if (/^\/users\/\d+$/.test(path)) return answer({ user: path.split("/")[2], name: "account", administrator: false, senders: [] });
    if (path === "/relations/check") return answer({ allowed: false });

    return answer({ code: "not-found", error: "no such route" }, 404);
  },
  { headers: true }
);

process.env.WEB_SERVER_TOKEN = "token";

const platformRead = await routeOf<CreditAllowanceView>(import("../../../apps/web/server/api/organization/platform/allowance.get"));
const platformChange = await routeOf<CreditAllowanceView>(import("../../../apps/web/server/api/organization/platform/allowance.put"));
const unitRead = await routeOf<CreditAllowanceView>(import("../../../apps/web/server/api/organization/units/[unit]/supply/allowance.get"));
const unitChange = await routeOf<CreditAllowanceView>(import("../../../apps/web/server/api/organization/units/[unit]/supply/allowance.put"));
const personRead = await routeOf<CreditAllowanceView>(import("../../../apps/web/server/api/organization/people/[user]/allowance.get"));
const personChange = await routeOf<CreditAllowanceView>(import("../../../apps/web/server/api/organization/people/[user]/allowance.put"));

const headed = (params: Record<string, string>, body?: unknown, key = HEAD): RouteEvent => ({ params, body, context: { agencyOwner: { "owner-key": key, "owner-role": "member" } } }) as RouteEvent;
const unit = (body?: unknown, key = HEAD) => headed({ unit: String(UNIT) }, body, key);
const person = (body?: unknown) => headed({ user: String(PERSON) }, body);
const writes = () => service.asked.filter((call) => call.method === "PUT").map((call) => [call.path, call.body]);

describe("the monthly credit allowance", () => {
  test("a unit that says nothing stands as the smallest the links above leave", async () => {
    expect(await unitRead(unit())).toEqual({ stands: 3000, above: 3000, own: null, delegation: "inherit", writable: true, lockedBy: null, locker: null });
  });

  test("the platform's own word stands as written, nothing above it", async () => {
    expect(await platformRead(headed({}, undefined, ADMIN))).toEqual({ stands: 8000, above: "unlimited", own: 8000, delegation: "inherit", writable: true, lockedBy: null, locker: null });
  });

  test("a person's reads the chain of the person", async () => {
    expect((await personRead(person())).above).toBe(3000);
  });

  test("a choice is written as the amount it names, following above as none, beside its delegation", async () => {
    service.asked.length = 0;

    await unitChange(unit({ allowance: 1200, delegation: "lock" }));
    await unitChange(unit({ allowance: "unlimited" }));
    await unitChange(unit({ allowance: null }));
    await platformChange(headed({}, { allowance: 0 }, ADMIN));
    await personChange(person({ allowance: 40 }));

    expect(writes()).toEqual([
      [`/chain/kinds/supply.credit-allowance/links/unit%3A${UNIT}/value`, { value: 1200 }],
      [`/chain/kinds/supply.credit-allowance/links/unit%3A${UNIT}/delegation`, { delegation: "lock" }],
      [`/chain/kinds/supply.credit-allowance/links/unit%3A${UNIT}/value`, { value: "unlimited" }],
      [`/chain/kinds/supply.credit-allowance/links/unit%3A${UNIT}/value`, { value: null }],
      ["/chain/kinds/supply.credit-allowance/links/platform/value", { value: 0 }],
      [`/chain/kinds/supply.credit-allowance/links/person%3A${PERSON}/value`, { value: 40 }]
    ]);
  });

  test("a body naming no allowance and no delegation, or an amount below nothing or not whole, is refused and writes nothing", async () => {
    service.asked.length = 0;

    for (const body of [{}, { allowance: -1 }, { allowance: 1.5 }, { allowance: "many" }, { delegation: "maybe" }]) {
      expect({ body, status: (await asked(unitChange, unit(body))).status }).toEqual({ body, status: 400 });
      expect({ body, status: (await asked(personChange, person(body))).status }).toEqual({ body, status: 400 });
    }

    expect(writes()).toEqual([]);
  });

  test("a reader the account service refuses the link is refused", async () => {
    reader = "99";

    try {
      expect((await asked(unitRead, unit(undefined, "99"))).status).toBe(403);
    } finally {
      reader = HEAD;
    }
  });
});
