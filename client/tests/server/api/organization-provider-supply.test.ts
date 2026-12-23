import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import { wording } from "../../../apps/web/shared/wording";

import type { UnitSupplyView } from "../../../apps/web/shared/organisation-supply";
import type { RouteEvent } from "../../support/nitro";

// The supply tab's providers and models (docs/web.md, 「System and organisation」, the supply tab): each provider the agency's
// `GET /withheld-models` names, its offered flag read off the chain as the signed-in head reads a source, and the
// models a link above withholds named by that link beside the unit's own list off its link; a flag written on the
// chain in the head's name, and a list judged by the agency and written on the chain naming it as the kind's declarer.

const UNIT = 21;
const COMPANY = 1;
const HEAD = "11";
const LINK = `unit:${UNIT}`;

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser", "requireUserSession"]);
globals.requireUserSession = async () => ({ user: { id: Number(HEAD), name: `member-${HEAD}` }, sid: "bmo.sid=head" });
globals.signedInUser = async () => ({ id: Number(HEAD), name: `member-${HEAD}`, administrator: false });

const entry = (kind: string, value: unknown, lockedBy: string | null = null) => ({ kind, link: LINK, value, delegation: "inherit", rules: [], writable: lockedBy === null, lockedBy });

// What the unit's link holds of each kind. The first provider's own list names one model a link above names as well.
const unitLinks: Record<string, ReturnType<typeof entry>> = {
  "supply.organisation": entry("supply.organisation", null),
  "supply.personal-local-ai": entry("supply.personal-local-ai", null),
  "provider.alpha.offered": entry("provider.alpha.offered", null),
  "provider.alpha.withheld-models": entry("provider.alpha.withheld-models", { withheld: ["alpha-large", "alpha-small"] }),
  "provider.registered.offered": entry("provider.registered.offered", false),
  "provider.registered.withheld-models": entry("provider.registered.withheld-models", null, `unit:${COMPANY}`)
};
const UNIT_NAMES: Record<string, string> = { [String(UNIT)]: "Team", [String(COMPANY)]: "Company" };

const service = standIn(
  "WEB_SERVER",
  (call) => {
    if (call.method === "GET" && call.path === "/chain/kinds") return answer({ kinds: Object.keys(unitLinks).map((key) => ({ key, declaredBy: "agency" })) });

    const resolve = /^\/chain\/kinds\/([^/]+)\/resolve\?/.exec(call.path);

    if (call.method === "GET" && resolve !== null) {
      const kind = decodeURIComponent(resolve[1]!);
      const held = unitLinks[kind];

      if (held === undefined) return answer({ code: "no-such-kind", error: "no such kind" }, 404);

      return answer({ kind, subject: LINK, path: [], layers: held.value === null ? [] : [{ link: LINK, value: held.value }], value: held.value ?? true });
    }

    const link = /^\/chain\/kinds\/([^/]+)\/links\/([^/]+)(?:\/(value|delegation))?$/.exec(call.path);

    if (link !== null) {
      const held = unitLinks[decodeURIComponent(link[1]!)];

      if (held === undefined) return answer({ code: "no-such-kind", error: "no such kind" }, 404);
      if (call.headers?.["owner-key"] !== HEAD) return answer({ code: "forbidden", error: "not a writer of the link" }, 403);

      return answer(held);
    }

    if (call.method === "PUT" && call.path === `/units/${UNIT}/secrets/team-key`) return answer({ name: "team-key", bytes: 6, changedAt: 1 });

    const unit = /^\/units\/(\d+)$/.exec(call.path);

    if (call.method === "GET" && unit !== null) return answer({ id: Number(unit[1]), name: UNIT_NAMES[unit[1]!], heads: [], members: [], left: [], concurrent: [], acting: [] });

    return answer({ code: "not-found", error: "no such route" }, 404);
  },
  { headers: true }
);

const agency = standIn(
  "AGENCY",
  (call) => {
    if (call.method === "GET" && call.path === `/organisation-supply/${UNIT}`) return answer({ items: [] });
    if (call.method === "PATCH" && call.path === `/organisation-supply/${UNIT}/account-a`) return answer({ unit: UNIT, items: [] });
    if (call.method === "POST" && call.path === `/organisation-supply/${UNIT}`) return answer({ id: "key-1" }, 201);
    if (call.method === "GET" && call.path === `/withheld-models?unit=${UNIT}`) {
      return answer({
        subject: LINK,
        providers: [
          {
            provider: "alpha",
            label: "Alpha",
            models: [
              { id: "alpha-large", withheld: true, from: `unit:${COMPANY}` },
              { id: "alpha-small", withheld: true, from: LINK },
              { id: "alpha-tiny", withheld: false, from: null }
            ]
          },
          // A built-in provider is said by the pack's word, never by the agency's English label.
          { provider: "registered", label: "Registered models", models: [{ id: "beta-one", withheld: true, from: "platform" }] },
          // A provider whose kinds the chain does not hold stands on no row.
          { provider: "gamma", label: "Gamma", models: [] }
        ]
      });
    }
    if (call.method === "POST" && call.path === "/withheld-models/judge") {
      const said = call.body?.value as { withheld?: string[] } | null;

      if (said?.withheld?.includes("alpha-huge") === true) return answer({ code: "unknown-model", error: "alpha lists no model alpha-huge" }, 404);

      return answer({ value: said === null ? null : { withheld: [...(said?.withheld ?? [])].sort() } });
    }

    return answer({ code: "not-found", error: "no such route" }, 404);
  },
  { headers: true }
);

process.env.WEB_SERVER_TOKEN = "token";
process.env.AGENCY_TOKEN = "token";

const supply = await routeOf<UnitSupplyView>(import("../../../apps/web/server/api/organization/units/[unit]/supply.get"));
const item = await routeOf(import("../../../apps/web/server/api/organization/units/[unit]/supply/keys/[item].patch"));
const added = await routeOf(import("../../../apps/web/server/api/organization/units/[unit]/supply/keys.post"));
const change = await routeOf(import("../../../apps/web/server/api/organization/units/[unit]/supply/providers/[provider].put"));

const writes = () => service.asked.filter((call) => call.method === "PUT").map((call) => [call.path, call.body, call.headers?.["owner-key"], call.headers?.["declared-by"]]);
const headed = (provider: string, body: unknown): RouteEvent => ({ params: { unit: String(UNIT), provider }, body, context: { agencyOwner: { "owner-key": HEAD, "owner-role": "member" } } }) as RouteEvent;

describe("the supply tab's providers and models", () => {
  test("stand per provider: its flag as the unit holds it, the models a link above withholds named by that link, and the unit's own list", async () => {
    const view = await supply(({ params: { unit: String(UNIT) }, query: { company: "false" }, context: { agencyOwner: { "owner-key": HEAD, "owner-role": "member" } } }) as RouteEvent);

    expect(view.providers).toEqual([
      {
        provider: "alpha",
        label: "Alpha",
        offered: { stands: true, closedHere: false, delegation: "inherit", writable: true, lockedBy: null, locker: null },
        models: [
          { id: "alpha-large", above: { by: "unit", name: "Company" } },
          { id: "alpha-small", above: null },
          { id: "alpha-tiny", above: null }
        ],
        withheld: { own: ["alpha-large", "alpha-small"], writable: true, lockedBy: null, locker: null }
      },
      {
        provider: "registered",
        label: wording("agents.label.provider_registered"),
        offered: { stands: false, closedHere: true, delegation: "inherit", writable: true, lockedBy: null, locker: null },
        models: [{ id: "beta-one", above: { by: "platform" } }],
        withheld: { own: [], writable: false, lockedBy: `unit:${COMPANY}`, locker: { by: "unit", name: "Company" } }
      }
    ]);
  });

  test("a flag is written on the chain in the head's name, and a list judged by the agency is written naming it as the declarer", async () => {
    service.asked.length = 0;
    agency.asked.length = 0;

    await change(headed("alpha", { closed: true, delegation: "lock" }));
    await change(headed("alpha", { withheld: ["alpha-tiny", "alpha-small"] }));
    await change(headed("alpha", { withheld: [] }));

    expect(agency.asked.filter((call) => call.method === "POST").map((call) => call.body)).toEqual([
      { provider: "alpha", value: { withheld: ["alpha-tiny", "alpha-small"] } },
      { provider: "alpha", value: null }
    ]);
    expect(writes()).toEqual([
      [`/chain/kinds/provider.alpha.offered/links/unit%3A${UNIT}/value`, { value: false }, HEAD, undefined],
      [`/chain/kinds/provider.alpha.offered/links/unit%3A${UNIT}/delegation`, { delegation: "lock" }, HEAD, undefined],
      [`/chain/kinds/provider.alpha.withheld-models/links/unit%3A${UNIT}/value`, { value: { withheld: ["alpha-small", "alpha-tiny"] } }, HEAD, "agency"],
      [`/chain/kinds/provider.alpha.withheld-models/links/unit%3A${UNIT}/value`, { value: null }, HEAD, "agency"]
    ]);
  });

  test("a list the agency refuses is said in the pack's words and nothing is written, and a body of no change is refused first", async () => {
    service.asked.length = 0;

    const refused = await asked(change, headed("alpha", { withheld: ["alpha-huge"] }));

    expect({ status: refused.status, message: refused.message }).toEqual({ status: 404, message: wording("org_agents.error.unknown_model") });

    for (const [provider, body] of [["alpha", {}], ["alpha", { withheld: "alpha-tiny" }], ["Alpha/../x", { closed: true }]] as const) {
      expect({ provider, body, status: (await asked(change, headed(provider, body))).status }).toEqual({ provider, body, status: 400 });
    }

    expect(writes()).toEqual([]);
  });

  test("a key of the unit's added writes its value to the unit's secret space, and the agency is told the name alone", async () => {
    service.asked.length = 0;
    agency.asked.length = 0;

    const add = (body: unknown) => ({ params: { unit: String(UNIT) }, body, context: { agencyOwner: { "owner-key": HEAD, "owner-role": "member" } } }) as RouteEvent;

    expect(await added(add({ road: "codex", name: "team-key", value: "sk-new" }))).toEqual({ ok: true });
    expect(writes()).toEqual([[`/units/${UNIT}/secrets/team-key`, { value: "sk-new", encoding: "text", replace: true, fields: false }, HEAD, undefined]]);
    expect(agency.asked.map((call) => [call.path, call.body])).toEqual([[`/organisation-supply/${UNIT}`, { road: "codex", secret: "team-key" }]]);
    expect((await asked(added, add({ road: "codex", name: "team-key" }))).status).toBe(400);
  });

  test("an account of the unit's is renamed and switched in the head's name, only what was sent", async () => {
    agency.asked.length = 0;

    const named = (body: unknown) => ({ params: { unit: String(UNIT), item: "account-a" }, body, context: { agencyOwner: { "owner-key": HEAD, "owner-role": "member" } } }) as RouteEvent;

    await item(named({ name: " work " }));
    await item(named({ enabled: false }));

    expect((await asked(item, named({}))).status).toBe(400);
    expect((await asked(item, named({ name: " " }))).status).toBe(400);
    expect(agency.asked.map((call) => [call.body, call.headers?.["owner-key"]])).toEqual([
      [{ name: "work" }, HEAD],
      [{ enabled: false }, HEAD]
    ]);
  });
});
