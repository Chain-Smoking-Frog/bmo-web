import { describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { PeakRestView } from "../../../apps/web/shared/peak-rest";

// The agents resting for their providers' peak hours as the console reads them, and the switch and the work-now it
// writes on a reader's own agent (the agency's docs/peak-hours.md).

Object.assign(globalThis, await import("../../../apps/web/server/utils/peak-rest"));

const UNTIL = 1_800_000_000;
const agency = standIn("AGENCY", (call) => {
  if (call.path.startsWith("/role-agents")) return answer({ items: [{ name: "worker-u1", peakRestUntil: UNTIL }, { name: "seeker-u1", peakRestUntil: null }] });
  if (call.body?.peakWork === true && call.path.endsWith("/seeker-u1")) return answer({ code: "not-peak-resting", error: "not resting" }, 409);

  return answer({});
});

const read = await routeOf<PeakRestView>(import("../../../apps/web/server/api/peak-rest.get"));
const change = await routeOf<unknown>(import("../../../apps/web/server/api/account/own-agents/[name].patch"));

const globals = globalThis as unknown as { signedInUser: () => Promise<unknown> };

async function as<T>(user: { id: number | null; administrator: boolean }, run: () => Promise<T>): Promise<T> {
  const before = globals.signedInUser;

  globals.signedInUser = async () => ({ name: "tester", ...user });
  try {
    return await run();
  } finally {
    globals.signedInUser = before;
  }
}

describe("the peak rests", () => {
  test("are a member's own agents alone, and every agent for the administrator", async () => {
    agency.asked.length = 0;

    const member = await as({ id: 7, administrator: false }, () => asked(read, {}));

    expect(member.answer).toEqual({ until: { "worker-u1": UNTIL } });
    await as({ id: 1, administrator: true }, () => asked(read, {}));
    expect(agency.asked.map((call) => call.path)).toEqual(["/role-agents?ownerAccount=7", "/role-agents"]);
    expect((await as({ id: null, administrator: false }, () => asked(read, {}))).answer).toEqual({ until: {} });
    expect(agency.asked).toHaveLength(2);
  });

  test("the switch and work-now are written on the reader's own agent, and a refusal is said", async () => {
    agency.asked.length = 0;
    await as({ id: 1, administrator: false }, async () => {
      expect((await asked(change, { params: { name: "worker-u1" }, body: { peakRest: true } })).status).toBe(200);
      expect((await asked(change, { params: { name: "worker-u1" }, body: { peakWork: true } })).status).toBe(200);
      expect((await asked(change, { params: { name: "seeker-u1" }, body: { peakWork: true } })).status).toBe(409);
      expect((await asked(change, { params: { name: "worker-u1" }, body: { peakRest: "yes" } })).status).toBe(400);
    });
    expect(agency.asked.map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: "PATCH", path: "/own-agents/1/worker-u1", body: { peakRest: true } },
      { method: "PATCH", path: "/own-agents/1/worker-u1", body: { peakWork: true } },
      { method: "PATCH", path: "/own-agents/1/seeker-u1", body: { peakWork: true } }
    ]);
  });
});
