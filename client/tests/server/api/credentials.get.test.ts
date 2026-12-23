import { describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { CredentialsView } from "../../../apps/web/shared/credentials";

// Whose credentials a read names (docs/web.md, 「System and organisation」, the supply tab): the person `account` points
// at, as the agency judges who may read them.

Object.assign(globalThis, await import("../../../apps/web/server/utils/road-credentials"));

const agency = standIn("AGENCY", () => answer({ holder: { account: 7, unit: null }, items: [] }));
const read = await routeOf<CredentialsView>(import("../../../apps/web/server/api/credentials.get"));

describe("the credentials a road may name", () => {
  test("are read as the person the account points at", async () => {
    expect((await asked(read, { query: { account: "7" } })).status).toBe(200);
    expect(agency.asked.map((call) => call.path)).toEqual(["/credentials?account=7"]);
  });

  test("are not read for an account that is no number", async () => {
    agency.asked.length = 0;

    expect((await asked(read, { query: { account: "agent-a" } })).status).toBe(400);
    expect(agency.asked).toEqual([]);
  });
});
