import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { AccountsRuleView } from "../../../apps/web/shared/organisation-supply";
import type { RouteEvent } from "../../support/nitro";

// The personal-account rule (docs/web.md, 「System and organisation」, the supply tab; docs/accounts.md, 「The
// personal-account rule」): what the links above leave read off the chain's resolution, the unit's own word off its
// link, and a choice written on the chain as the kinds of account it leaves, in the head's name.

const UNIT = 21;
const COMPANY = 1;
const HEAD = "11";
const LINK = `unit:${UNIT}`;

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["signedInUser"]);
globals.signedInUser = async () => ({ id: Number(HEAD), name: `member-${HEAD}`, administrator: false });

// The company forbids its people's own supply; the team says nothing of its own.
const service = standIn(
  "WEB_SERVER",
  (call) => {
    if (call.method === "GET" && call.path.startsWith("/chain/kinds/supply.accounts/resolve?")) {
      return answer({ kind: "supply.accounts", subject: LINK, path: [], layers: [{ link: "platform", value: ["personal", "shared"] }, { link: `unit:${COMPANY}`, value: ["shared"] }], value: ["shared"] });
    }

    if (call.path.startsWith(`/chain/kinds/supply.accounts/links/unit%3A${UNIT}`)) {
      if (call.headers?.["owner-key"] !== HEAD) return answer({ code: "forbidden", error: "not a writer of the link" }, 403);

      return answer({ kind: "supply.accounts", link: LINK, delegation: "inherit", rules: [], writable: true });
    }

    return answer({ code: "not-found", error: "no such route" }, 404);
  },
  { headers: true }
);

process.env.WEB_SERVER_TOKEN = "token";

const read = await routeOf<AccountsRuleView>(import("../../../apps/web/server/api/organization/units/[unit]/supply/accounts.get"));
const change = await routeOf<AccountsRuleView>(import("../../../apps/web/server/api/organization/units/[unit]/supply/accounts.put"));

const headed = (body?: unknown): RouteEvent => ({ params: { unit: String(UNIT) }, body, context: { agencyOwner: { "owner-key": HEAD, "owner-role": "member" } } }) as RouteEvent;
const writes = () => service.asked.filter((call) => call.method === "PUT").map((call) => [call.path, call.body]);

describe("the personal-account rule at a unit", () => {
  test("stands as the links above leave it where the unit follows them", async () => {
    expect(await read(headed())).toEqual({ stands: "shared", above: "shared", own: null, delegation: "inherit", writable: true, lockedBy: null, locker: null });
  });

  test("a choice is written as the kinds of account it leaves, following above as none, beside its delegation", async () => {
    service.asked.length = 0;

    await change(headed({ rule: "personal", delegation: "lock" }));
    await change(headed({ rule: "both" }));
    await change(headed({ rule: null }));

    expect(writes()).toEqual([
      [`/chain/kinds/supply.accounts/links/unit%3A${UNIT}/value`, { value: ["personal"] }],
      [`/chain/kinds/supply.accounts/links/unit%3A${UNIT}/delegation`, { delegation: "lock" }],
      [`/chain/kinds/supply.accounts/links/unit%3A${UNIT}/value`, { value: ["personal", "shared"] }],
      [`/chain/kinds/supply.accounts/links/unit%3A${UNIT}/value`, { value: null }]
    ]);
  });

  test("a body naming no rule and no delegation is refused and writes nothing", async () => {
    service.asked.length = 0;

    for (const body of [{}, { rule: "none" }, { rule: "everyone" }, { delegation: "maybe" }]) {
      expect({ body, status: (await asked(change, headed(body))).status }).toEqual({ body, status: 400 });
    }

    expect(writes()).toEqual([]);
  });
});
