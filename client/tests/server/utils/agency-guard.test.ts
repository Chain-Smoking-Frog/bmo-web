import { describe, expect, test } from "bun:test";

import { guardAgencyCall } from "../../../apps/web/server/utils/agency-guard";

import type { GuardReads, GuardedOwner } from "../../../apps/web/server/utils/agency-guard";
import type { SectionRow } from "../../../apps/web/shared/sections";

// What a person may reach of agent management in the agency, judged by the console before a call goes out
// (docs/web.md, 「Access」): each part stands under its console section, a change needs its own section's write, the
// agent list is every person's, their own rows read and changed whatever they hold, the administrator is not judged, a
// call made for a person that names no user is refused, a permission that cannot be read is no access, and a unit's row or an add naming a unit asks no section.

const MEMBER = { key: "7", role: "member" };

function reads(grants: Partial<Record<SectionRow["section"], "read" | "write">>, unitRows: string[] = [], ownRows: string[] = []): GuardReads {
  return {
    sections: async () =>
      Object.entries(grants).map(([section, access]) => ({ section, read: true, write: access === "write" }) as SectionRow),
    rowIsUnits: async (part, name) => unitRows.includes(`${part}/${name}`),
    rowIsOwn: async (part, name) => ownRows.includes(`${part}/${name}`)
  };
}

const failing: GuardReads = {
  sections: async () => {
    throw new Error("account service down");
  },
  rowIsUnits: async () => false,
  rowIsOwn: async () => false
};

async function judged(method: string, path: string, given: GuardReads, owner: GuardedOwner = MEMBER, body: Record<string, unknown> | null = null) {
  return await guardAgencyCall({ method, path, body }, owner, given);
}

describe("the agency guard", () => {
  test("a member reads each kind under its own section, and the models and model files under no other", async () => {
    expect(await judged("GET", "/supervisors", reads({ supervisors: "read" }))).toBeNull();
    expect(await judged("GET", "/repositories/repo-a", reads({ repositories: "read" }))).toBeNull();
    expect(await judged("GET", "/models", reads({ models: "read" }))).toBeNull();
    expect((await judged("GET", "/models", reads({ supervisors: "read" })))?.status).toBe(403);
    expect((await judged("GET", "/model-catalogue", reads({ models: "read" })))?.status).toBe(403);
  });

  test("the agent list is every person's, the agency narrowing it, while the models and the model files are not", async () => {
    for (const part of ["/supervisors", "/roles", "/role-agents", "/repositories"]) {
      expect(await judged("GET", part, reads({}))).toBeNull();
    }

    expect(await judged("GET", "/models", reads({}))).toMatchObject({ status: 403, code: "forbidden" });
    expect(await judged("GET", "/model-catalogue", reads({}))).toMatchObject({ status: 403, code: "forbidden" });
  });

  test("a person's own row is read and changed whatever sections they hold, another's under its section alone", async () => {
    const own = reads({}, [], ["/supervisors/own-bmo"]);

    expect(await judged("GET", "/supervisors/own-bmo/settings", own)).toBeNull();
    expect(await judged("PATCH", "/supervisors/own-bmo", own)).toBeNull();
    expect(await judged("GET", "/supervisors/agent-a", own)).toMatchObject({ status: 403 });
    expect(await judged("PATCH", "/supervisors/agent-a", own)).toMatchObject({ status: 403 });
  });

  test("a change needs its own section's write", async () => {
    expect(await judged("PATCH", "/supervisors/agent-a", reads({ supervisors: "write" }))).toBeNull();
    expect(await judged("PATCH", "/supervisors/agent-a", reads({ supervisors: "read" }))).toMatchObject({ status: 403 });
    expect(await judged("POST", "/role-agents", reads({ supervisors: "write" }))).toMatchObject({ status: 403 });
    expect(await judged("POST", "/role-agents", reads({ roles: "write" }))).toBeNull();
  });

  test("the administrator is not judged, nor a route of another kind", async () => {
    expect(await judged("DELETE", "/roles/worker", reads({}), { key: "1", role: "administrator" })).toBeNull();
    expect(await judged("GET", "/sessions", reads({}))).toBeNull();
  });

  test("a call naming no user is refused, whatever role it carries, before any permission is read", async () => {
    for (const owner of [{ key: null, role: null }, { key: " ", role: "member" }, { key: null, role: "administrator" }]) {
      expect(await judged("GET", "/supervisors", failing, owner)).toMatchObject({ status: 403, code: "forbidden" });
      expect(await judged("DELETE", "/roles/worker", failing, owner)).toMatchObject({ status: 403, code: "forbidden" });
    }
  });

  test("a permission that cannot be read is no access", async () => {
    expect(await judged("GET", "/supervisors/agent-a", failing)).toMatchObject({ status: 503, code: "access-unchecked" });
  });

  test("a person's own repository add asks no section, the agency judging it by the chain", async () => {
    expect(await judged("POST", "/repositories", reads({}), MEMBER, { name: "my-repo", path: "/work/my-repo" })).toBeNull();
    expect(await judged("POST", "/repositories", reads({}), MEMBER, { name: "my-repo", ownerAccount: 7 })).toBeNull();
    expect(await judged("POST", "/repositories", reads({}), MEMBER, { name: "their-repo", ownerAccount: 8 })).toMatchObject({ status: 403 });
    expect(await judged("POST", "/role-agents", reads({}), MEMBER, { name: "mine", role: "worker" })).toMatchObject({ status: 403 });
  });

  test("a unit's row, or an add naming a unit, asks no section", async () => {
    expect(await judged("PATCH", "/repositories/unit-repo", reads({}, ["/repositories/unit-repo"]))).toBeNull();
    expect(await judged("POST", "/repositories", reads({}), MEMBER, { name: "unit-repo", ownerUnit: 12 })).toBeNull();
    expect(await judged("POST", "/models", reads({}), MEMBER, { name: "m", unit: 12 })).toBeNull();
    expect(await judged("PATCH", "/repositories/own-repo", reads({}, ["/repositories/unit-repo"]))).toMatchObject({ status: 403 });
    expect(await judged("PATCH", "/roles/worker", reads({}), MEMBER, { ownerUnit: 12 })).toMatchObject({ status: 403 });
  });
});
