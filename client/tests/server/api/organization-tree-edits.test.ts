import { beforeEach, describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import { wording } from "../../../apps/web/shared/wording";

import type { RouteEvent } from "../../support/nitro";

// The organisation tree a unit's head edits from the console (docs/boundary.md, 「Organisation units」; docs/accounts.md,
// 「Companies and organisation units」): every signed-in login asks as their own user, and the account service judges
// by its tree editing rule, its refusal said in the pack's words; a head's delete never takes people's accounts. Who
// may edit where is the service's own rule, tested with it; the stand-in lets the head and refuses anyone else.

const COMPANY = "1";
const UNIT = "21";
const PERSON = "30";
const HEAD = "11";
const MEMBER = "13";

const globals: Record<string, unknown> = globalThis;
let reader = HEAD;
let people: { user: string; name: string; left: boolean; administrator: boolean }[] = [];

globalsRestoredAfter(["signedInUser"]);
globals.signedInUser = async () => ({ id: Number(reader), name: `member-${reader}`, administrator: false });

const unitView = { id: Number(UNIT), name: "team-a", parent: 20, company: { id: 1, name: "company-a" }, path: [], children: [], heads: [], members: [] };
const row = { id: Number(UNIT), name: "team-a", parent: 20, open: false, mayOpen: true, mayEditUnder: true, mayEdit: true };

const replies: Record<string, () => Response> = {
  [`GET /units/tree?company=${COMPANY}`]: () => answer({ units: [row] }),
  [`PUT /units/${UNIT}/tree-edit`]: () => new Response(null, { status: 204 }),
  "POST /units": () => answer(unitView),
  [`PATCH /units/${UNIT}`]: () => answer(unitView),
  [`GET /units/${UNIT}/removal`]: () =>
    answer({
      unit: Number(UNIT),
      name: "team-a",
      company: Number(COMPANY),
      units: [{ id: Number(UNIT), name: "team-a" }],
      people,
      refusal: people.length > 0 ? "unit-holds-people" : null,
      counts: { units: 1 }
    }),
  [`DELETE /units/${UNIT}`]: () => answer({ removed: { units: 1 }, record: 3 })
};

const service = standIn(
  "WEB_SERVER",
  (call) => {
    if (call.path === "/attachments") return answer({ attachments: [] });

    const reply = replies[`${call.method} ${call.path}`];

    if (reply === undefined) return answer({ code: "not-found", error: "no such route" }, 404);

    return call.headers?.["owner-key"] === HEAD ? reply() : answer({ code: "forbidden", error: "not a head the unit above allowed" }, 403);
  },
  { headers: true }
);

process.env.WEB_SERVER_TOKEN = "token";

const routes: { name: string; asks: string[]; handler: (event: RouteEvent) => Promise<unknown>; event: RouteEvent }[] = [
  {
    name: "the tree read",
    asks: [`GET /units/tree?company=${COMPANY}`],
    handler: await routeOf(import("../../../apps/web/server/api/organization/companies/[company]/unit-tree.get")),
    event: { params: { company: COMPANY } }
  },
  {
    name: "a unit opened",
    asks: [`PUT /units/${UNIT}/tree-edit`],
    handler: await routeOf(import("../../../apps/web/server/api/organization/units/[unit]/tree-edit.put")),
    event: { params: { unit: UNIT }, body: { open: true } }
  },
  { name: "a unit made", asks: ["POST /units"], handler: await routeOf(import("../../../apps/web/server/api/organization/units.post")), event: { body: { name: "new", parent: Number(UNIT) } } },
  { name: "a unit renamed", asks: [`PATCH /units/${UNIT}`], handler: await routeOf(import("../../../apps/web/server/api/organization/units/[unit].patch")), event: { params: { unit: UNIT }, body: { name: "renamed" } } },
  { name: "a unit's removal read", asks: [`GET /units/${UNIT}/removal`], handler: await routeOf(import("../../../apps/web/server/api/organization/units/[unit]/removal.get")), event: { params: { unit: UNIT } } },
  {
    name: "a unit deleted",
    asks: [`GET /units/${UNIT}/removal`, `GET /units/${UNIT}/removal`, `DELETE /units/${UNIT}`],
    handler: await routeOf(import("../../../apps/web/server/api/organization/units/[unit]/removal.post")),
    event: { params: { unit: UNIT }, body: { confirm: "team-a" } }
  }
];

beforeEach(() => {
  service.asked.length = 0;
  people = [];
  reader = HEAD;
});

describe("a head's tree edit from the console", () => {
  test("goes through, the service asked as the head's login alone", async () => {
    for (const route of routes) {
      service.asked.length = 0;

      expect({ route: route.name, status: (await asked(route.handler, route.event)).status }).toEqual({ route: route.name, status: 200 });
      // A removal reads which services are attached as the console's own, naming no person.
      const own = service.asked.filter((call) => call.path !== "/attachments");

      expect(own.map((call) => `${call.method} ${call.path}`)).toEqual(route.asks);
      expect(new Set(own.map((call) => call.headers?.["owner-key"]))).toEqual(new Set([HEAD]));
      expect(service.asked.filter((call) => call.headers?.["owner-role"] !== undefined)).toEqual([]);
    }
  });

  test("by anyone the service does not let is refused in the pack's words", async () => {
    reader = MEMBER;

    for (const route of routes) {
      const refused = await asked(route.handler, route.event);

      expect({ route: route.name, status: refused.status, message: refused.message }).toEqual({
        route: route.name,
        status: 403,
        message: wording("organization.error.tree_edit_refused")
      });
    }
  });

  test("never takes people's accounts with the unit, whatever the body asks", async () => {
    people = [{ user: PERSON, name: "Member A", left: false, administrator: false }];
    const route = routes.find((each) => each.name === "a unit deleted");
    const outcome = await asked(route!.handler, { params: { unit: UNIT }, body: { confirm: "team-a", withPeople: true } });

    expect(outcome.answer).toMatchObject({ finished: false, refusal: "unit-holds-people" });
    expect(service.asked.filter((call) => call.method !== "GET")).toEqual([]);
  });

  test("an opening asks a yes or a no", async () => {
    const route = routes.find((each) => each.name === "a unit opened");
    const refused = await asked(route!.handler, { params: { unit: UNIT }, body: { open: "yes" } });

    expect([refused.status, refused.message]).toEqual([400, wording("organization.error.bad_request")]);
    expect(service.asked).toEqual([]);
  });
});
