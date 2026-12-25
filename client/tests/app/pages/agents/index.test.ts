import { describe, expect, test } from "bun:test";

import { ORGANIZATION_TABS } from "../../../../apps/web/app/domain/organization";

// The agent sections on the organisation screen's tab row (docs/web.md, 「System and organisation」, the agent tabs).

describe("the screen's sections", () => {
  test("stand as four tabs of the organisation screen's row, each loading its own section at the nodes it opens at", () => {
    const rows = ORGANIZATION_TABS.filter((tab) => ["roles", "repositories", "models", "model-files"].includes(tab.value));

    expect(rows.map((tab) => tab.value)).toEqual(["repositories", "models", "model-files", "roles"]);

    for (const [value, component] of [["roles", "AgentsRoles"], ["repositories", "AgentsRepositories"], ["models", "AgentsRegistry"], ["model-files", "AgentsCatalogue"]] as const) {
      const tab = rows.find((one) => one.value === value)!;

      expect(tab.load!.toString()).toContain(component);
      expect(Object.keys(tab.links ?? {}).sort()).toEqual(value === "model-files" || value === "roles" ? ["platform"] : ["me", "platform"]);
      expect(tab.wide).toBe(true);
    }

    // The roles and the model files are the platform's presets and files: they open for no reader at a company however
    // their sections read. At one's own node the roles tab shows the reader's own roles.
    const head = { administrator: false, roster: true, supply: true, memory: true, heads: true, speech: true, known: true };

    for (const value of ["roles", "model-files"]) expect(rows.find((one) => one.value === value)!.opens({ ...head, agents: ["roles", "model-files"] })).toBe(false);

    // The two row resources open for a head holding their section and for no one else at a company; the section
    // alone, without a unit to head, opens neither of them there.
    for (const value of ["repositories", "models"] as const) expect(rows.find((one) => one.value === value)!.opens({ ...head, agents: [value] })).toBe(true);
    for (const value of ["repositories", "models"] as const) expect(rows.find((one) => one.value === value)!.opens({ ...head, agents: [] })).toBe(false);
    expect(rows.find((one) => one.value === "repositories")!.opens({ ...head, agents: ["models"] })).toBe(false);
  });
});
