import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import type { OwnRolesView } from "../../../apps/web/shared/own-roles";

// A person's own roles and their changes over the supplied ones as the console relays them (the agency's
// docs/api.md, 「own-roles」).

Object.assign(globalThis, await import("../../../apps/web/server/utils/own-roles"));

const SUPPLIED = { name: "seeker", label: "Seeker", line: "search", description: "Finds", prompt: "Search well.", bundles: ["web.read"], skills: null, layer: null, off: false, offFrom: null, needed: false, locked: null, fixed: [] };

const agency = standIn("AGENCY", (call) => {
  if (call.method === "GET")
    return answer({
      change: { allowed: true, from: null },
      roles: [
        { ...SUPPLIED, layer: { prompt: "Mine.", description: null, bundles: null, skills: null }, off: true, offFrom: "person:7" },
        { ...SUPPLIED, name: "browser", off: true, offFrom: "platform", locked: "platform", fixed: ["instructions"] }
      ],
      own: [{ name: "notes-u7", label: "notes", line: "worker", description: null, prompt: null, bundles: [], skills: [], followsAsker: true }],
      most: 20,
      nameMost: 24,
      bundles: [{ name: "web.read", code: "web-read", label: "Web reading" }],
      skills: ["a-skill"],
      lines: ["worker"]
    });
  if (call.path.endsWith("/worker")) return answer({ code: "role-needed", error: "needed" }, 409);
  if (call.method === "POST") return answer({ name: "notes-u7" }, 201);

  return answer({});
});

const read = await routeOf<OwnRolesView>(import("../../../apps/web/server/api/account/own-roles.get"));
const add = await routeOf<{ name: string }>(import("../../../apps/web/server/api/account/own-roles.post"));
const change = await routeOf<unknown>(import("../../../apps/web/server/api/account/own-roles/[name].patch"));
const remove = await routeOf<unknown>(import("../../../apps/web/server/api/account/own-roles/[name].delete"));

const globals: Record<string, unknown> = globalThis;

async function as<T>(id: number | null, run: () => Promise<T>): Promise<T> {
  const before = globals.signedInUser;

  globals.signedInUser = async () => ({ name: "tester", id, administrator: false });
  try {
    return await run();
  } finally {
    globals.signedInUser = before;
  }
}

describe("the reader's own roles", () => {
  test("are read for their own account, their own switch-off told apart from one above", async () => {
    agency.asked.length = 0;

    const view = (await as(7, () => asked(read, {}))).answer as OwnRolesView;
    const [mine, theirs] = view.roles;

    expect(agency.asked.map((call) => call.path)).toEqual(["/own-roles/7"]);
    expect(mine).toMatchObject({ off: true, offOwn: true, offBy: null, locked: null, layer: { prompt: "Mine.", bundles: null } });
    expect(theirs).toMatchObject({ off: true, offOwn: false, offBy: { by: "platform" }, locked: { by: "platform" }, fixed: ["instructions"], layer: null });
    expect(view.own).toEqual([expect.objectContaining({ name: "notes-u7", skills: [], followsAsker: true })]);
    expect((await as(null, () => asked(read, {}))).status).toBe(404);
  });

  test("are added, changed and removed on their own account, and a refusal is said in the pack's words", async () => {
    agency.asked.length = 0;
    await as(7, async () => {
      expect((await asked(add, { body: { name: "notes", label: "notes", line: "worker", bundles: [] } })).answer).toEqual({ name: "notes-u7" });
      expect((await asked(change, { params: { name: "seeker" }, body: { prompt: null, off: true, owner: 1 } })).status).toBe(200);
      expect((await asked(remove, { params: { name: "seeker" } })).status).toBe(200);

      const refused = await asked(change, { params: { name: "worker" }, body: { off: true } });

      expect(refused.status).toBe(409);
      expect(JSON.stringify(refused)).toContain(wording("own_roles.error.needed"));
    });
    expect(agency.asked.map(({ method, path }) => `${method} ${path}`)).toEqual(["POST /own-roles/7", "PATCH /own-roles/7/seeker", "DELETE /own-roles/7/seeker", "PATCH /own-roles/7/worker"]);
    expect(agency.asked[0]!.body).toEqual({ name: "notes", label: "notes", line: "worker", bundles: [] });
    expect(agency.asked[1]!.body).toEqual({ prompt: null, off: true });
  });

  test("a body out of shape never reaches the agency", async () => {
    agency.asked.length = 0;
    await as(7, async () => {
      expect((await asked(change, { params: { name: "seeker" }, body: { bundles: "web.read" } })).status).toBe(400);
      expect((await asked(change, { params: { name: "seeker" }, body: {} })).status).toBe(400);
      expect((await asked(add, { body: { name: "notes", label: "notes", line: "worker" } })).status).toBe(400);
    });
    expect(agency.asked).toEqual([]);
  });
});
