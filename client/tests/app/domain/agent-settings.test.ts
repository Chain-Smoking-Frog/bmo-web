import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import { searchSettings, settingsAnchor } from "../../../apps/web/app/domain/agent-settings";

describe("the settings search", () => {
  const entries = [
    { id: "role-builder", tab: "roles" as const, label: "builder", fields: [{ label: "name", text: "builder", shown: true }, { label: "label", text: "Builder", shown: false }] },
    { id: "repository-repo-a", tab: "repositories" as const, label: "repo-a", fields: [{ label: "path", text: "/srv/repo-a", shown: true }, { label: "preamble", text: "sanitizer", shown: false }] }
  ];

  test("finds a row by what it shows and by what it only holds, and names the tab", () => {
    expect(searchSettings(wording, entries, "builder").map((hit) => hit.entry.id)).toEqual(["role-builder"]);
    expect(searchSettings(wording, entries, "sanitizer")[0]?.match).toEqual({ shown: false, hidden: { label: "preamble", snippet: "sanitizer" } });
    expect(searchSettings(wording, entries, wording("agents.label.tab_repositories")).map((hit) => hit.entry.id)).toEqual(["repository-repo-a"]);
    expect(searchSettings(wording, entries, "")).toEqual([]);
  });

  test("anchors a row by an id a page can carry", () => {
    expect(settingsAnchor("role-role:builder")).toBe("setting-role-role-builder");
  });
});
