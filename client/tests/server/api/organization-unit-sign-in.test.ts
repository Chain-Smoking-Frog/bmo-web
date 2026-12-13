import { describe, expect, test } from "bun:test";

import { fail } from "../../../apps/web/server/utils/fail";
import { wording } from "../../../apps/web/shared/wording";
import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { RouteEvent } from "../../support/nitro";

// The unit routes that read no session of their own stand behind the sign-in: a request nobody signed in is refused
// 401 and no unit is asked anything (docs/web.md, 「Access」).

const agency = standIn("AGENCY", () => answer({}));
const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireUserSession"]);

const routes: [string, Promise<{ default: unknown }>, RouteEvent][] = [
  ["declarations.get", import("../../../apps/web/server/api/organization/units/[unit]/declarations.get"), { params: { unit: "1" } }],
  ["declarations.post", import("../../../apps/web/server/api/organization/units/[unit]/declarations.post"), { params: { unit: "1" }, body: { role: "role-a" } }],
  ["declarations/[name].patch", import("../../../apps/web/server/api/organization/units/[unit]/declarations/[name].patch"), { params: { unit: "1", name: "agent-a" }, body: { enabled: true } }],
  ["declarations/[name].delete", import("../../../apps/web/server/api/organization/units/[unit]/declarations/[name].delete"), { params: { unit: "1", name: "agent-a" } }],
  ["declarations/models/[provider].get", import("../../../apps/web/server/api/organization/units/[unit]/declarations/models/[provider].get"), { params: { unit: "1", provider: "provider-a" } }],
  ["repositories.post", import("../../../apps/web/server/api/organization/units/[unit]/repositories.post"), { params: { unit: "1" }, body: { name: "repo-a", path: "/srv/repo-a" } }],
  ["supply/keys/[item].patch", import("../../../apps/web/server/api/organization/units/[unit]/supply/keys/[item].patch"), { params: { unit: "1", item: "key-a" }, body: { enabled: false } }],
  ["supply/keys/[item].delete", import("../../../apps/web/server/api/organization/units/[unit]/supply/keys/[item].delete"), { params: { unit: "1", item: "key-a" } }]
];

describe("a unit's agent routes with nobody signed in", () => {
  for (const [route, loading, event] of routes) {
    test(`${route} refuses 401 and asks the agency nothing`, async () => {
      const handler = await routeOf<unknown>(loading);
      const signedIn = globals.requireUserSession;

      agency.asked.length = 0;
      globals.requireUserSession = async () => {
        throw fail(401, wording("app.error.sign_in_required"));
      };

      try {
        expect(await asked(handler, event)).toMatchObject({ status: 401, message: wording("app.error.sign_in_required") });
        expect(agency.asked).toEqual([]);
      } finally {
        globals.requireUserSession = signedIn;
      }
    });
  }
});
