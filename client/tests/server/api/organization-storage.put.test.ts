import { describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

// A unit's storage setting saved (docs/web.md, 「System and organisation」, the storage tab): its value written through
// bmo-artifact and its delegation on the chain.

const artifact = standIn("ARTIFACT", () => answer({}));
const accounts = standIn("WEB_SERVER", (call) => answer(call.path === "/relations/check" ? { allowed: false } : {}));
const change = await routeOf<{ ok: true }>(import("../../../apps/web/server/api/organization/storage.put"));
const writes = () => [...artifact.asked, ...accounts.asked].filter((call) => call.method === "PUT").map((call) => [call.path, call.body]);

describe("a unit's storage setting", () => {
  test("writes the value and the lock", async () => {
    expect((await asked(change, { body: { unit: 21, value: { place: "node", node: "node-a" }, delegation: "lock" } })).status).toBe(200);
    expect(writes()).toEqual([
      ["/storage/unit%3A21", { value: { place: "node", node: "node-a" } }],
      ["/chain/kinds/artifact.storage/links/unit%3A21/delegation", { delegation: "lock" }]
    ]);
  });

  test("refuses a body that changes nothing", async () => {
    artifact.asked.length = 0;
    accounts.asked.length = 0;

    for (const body of [{}, { unit: 21 }]) expect((await asked(change, { body })).status).toBe(400);
    expect(writes()).toEqual([]);
  });
});
