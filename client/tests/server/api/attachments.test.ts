import { describe, expect, test } from "bun:test";

import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

// What one of a reader's agents is given as the console writes it to the agency (the agency's docs/api.md,
// 「attachments」).

Object.assign(globalThis, await import("../../../apps/web/server/utils/attachments"));

const agency = standIn("AGENCY", () => answer({}));

const write = await routeOf<unknown>(import("../../../apps/web/server/api/account/attachments/[kind]/[name].put"));

const globals: Record<string, unknown> = globalThis;

globals.signedInUser = async () => ({ id: 1, name: "tester", administrator: false });

const send = async (body: Record<string, unknown>) => await asked(write, { params: { kind: "agent", name: "worker-u1" }, body });

describe("an agent's attachments", () => {
  test("leave the built-ins as they stand where the write names none", async () => {
    const attached = { skills: ["skill-a"], mcp: [] };
    const builtIn = { skills: [], mcp: ["tool-a"] };

    agency.asked.length = 0;
    expect((await send(attached)).status).toBe(200);
    expect((await send({ ...attached, builtIn })).status).toBe(200);
    expect((await send({ ...attached, builtIn: { skills: [] } })).status).toBe(400);
    expect(agency.asked.map((call) => call.body)).toEqual([attached, { ...attached, builtIn }]);
  });
});
