import { expect, test } from "bun:test";

import { belongsTo, detailDescription, filteredRows, heldBy, itemOriginals, itemTexts, makerLine, platformRows, pluginAddress, rowFields, unlistedParts, usedLines } from "../../../apps/web/app/domain/platform-items";

import type { PlatformItem } from "../../../apps/web/shared/platform-items";

// The rows of the apps, tools and skills tab (docs/web.md, 「System and organisation」, the apps tab): what the kind and the
// search leave, and what a row says of who made an item and where it is used.

const t = (key: string, named?: Record<string, unknown>) => (named === undefined ? key : `${key} ${JSON.stringify(named)}`);

const item = (over: Partial<PlatformItem>): PlatformItem => ({
  kind: "tool",
  kinds: [over.kind ?? "tool"],
  name: "space/one",
  title: null,
  titles: {},
  description: null,
  descriptions: {},
  app: null,
  source: "tool-host",
  maker: null,
  plugin: null,
  holds: [],
  system: false,
  users: [],
  usedByRole: false,
  supervisors: null,
  ...over
});

const APP = item({ kind: "app", name: "app-a", source: "app", title: "Planner", app: { app: "app-a", title: "Planner", icon: null } });
const TOOL = item({ title: "Send", description: "Sends a letter.", app: APP.app });
const SKILL = item({ kind: "skill", name: "writing", source: "own", titles: { ko: "Titled" } });
const rows = platformRows([APP, TOOL, SKILL], [{ app: "app-a", title: "Planner", icon: null }]);
const found = (kind: "all" | "app" | "tool" | "skill", query: string, readings = new Map<string, string>(), states: string[] = []) =>
  filteredRows(
    rows,
    { kind, query },
    (row) => rowFields(t, row, "en", readings, row.item.kind === "app" ? states : []),
    (row) => itemTexts(row.item, "en", readings).title,
    "en"
  ).map((row) => row.item.name);

test("a row is named by kind, source and name, only an app's carries the node's switch, and a switch no item names still stands", () => {
  expect(rows.map((row) => [row.key, row.switch?.app ?? null])).toEqual([
    ["app:app:app-a", "app-a"],
    ["tool:tool-host:space/one", null],
    ["skill:own:writing", null]
  ]);
  expect(platformRows([], [{ app: "app-a", title: "Planner", icon: null }]).map((row) => [row.key, row.switch?.app])).toEqual([["app:app:app-a", "app-a"]]);
  expect(heldBy(rows, "app-a").map((row) => row.item.name)).toEqual(["space/one"]);
});

test("the list narrows to a kind and finds by every text of a row, as filed and as read", () => {
  expect(found("all", "")).toEqual(["app-a", "space/one", "writing"]);
  expect(found("skill", "")).toEqual(["writing"]);
  expect(found("all", " LETTER ")).toEqual(["space/one"]);
  expect(found("app", "letter")).toEqual([]);
  expect(found("all", "space/")).toEqual(["space/one"]);
  expect(found("all", "parcel")).toEqual([]);
  expect(found("all", "parcel", new Map([["Sends a letter.", "Sends a parcel."]]))).toEqual(["space/one"]);
  expect(found("all", "switched on", new Map(), ["switched on"])).toEqual(["app-a"]);
  expect(filteredRows(platformRows([item({ users: [{ kind: "agent", name: "agent-b", label: null }] })], []), { kind: "all", query: "agent-b" }, (row) => rowFields(t, row, "en", new Map()), () => "", "en")).toHaveLength(1);
});

test("a reading is asked of descriptions and of titles the locale lacks, never of an app's title", () => {
  expect(itemOriginals([APP, TOOL, item({ title: "Held", titles: { en: "Held" } })], "en")).toEqual(["Send", "Sends a letter."]);
  expect(itemTexts(TOOL, "en", new Map([["Send", "Post"]]))).toEqual({ title: "Post", description: "Sends a letter." });
  expect(itemTexts(SKILL, "ko", new Map())).toEqual({ title: "Titled", description: null });
  expect(itemTexts(item({}), "en", new Map()).title).toBe("space/one");
});

test("an item's details show the locale's own description before the maker's", () => {
  const both = item({ description: "Maker's.", descriptions: { ko: "Own." } });

  expect(detailDescription(both, "ko")).toEqual({ text: "Own.", own: true });
  expect(detailDescription(both, "ja")).toEqual({ text: "Maker's.", own: false });
  expect(detailDescription(item({ descriptions: { ko: "Own." } }), "ko")).toEqual({ text: "Own.", own: true });
  expect(detailDescription(item({}), "ko")).toBeNull();
});

test("an item says who made it, the app it belongs to and who uses it", () => {
  expect(makerLine(t, SKILL)).toBe("apps.label.source_own");
  expect(makerLine(t, item({ maker: "unit-a" }))).toBe("unit-a");
  expect(makerLine(t, item({ source: "installed" }))).toBe("apps.label.source_installed");
  expect(makerLine(t, TOOL)).toBe("apps.label.maker_unknown");
  expect(belongsTo(TOOL)).toBe("Planner");
  expect(belongsTo(APP)).toBeNull();
  expect(usedLines(t, TOOL)).toEqual(["apps.label.unused"]);
  expect(usedLines(t, item({ system: true }))).toEqual(["apps.label.system_only"]);
  expect(usedLines(t, item({ users: [{ kind: "agent", name: "agent-a", label: null }, { kind: "role", name: "role-a", label: "Writer" }] }))).toEqual([
    'apps.label.used_by_roles {"names":"Writer"}',
    'apps.label.used_by_agents {"names":"agent-a"}'
  ]);
});

test("a plugin of an app and a skill stands under both kinds and is found by what it holds", () => {
  const plugin = item({ kind: "app", kinds: ["app", "skill"], name: "shared-3-1-kit", source: "app", plugin: "plugin-1", holds: [{ kind: "skill", name: "kit-notes", titles: {} }] });
  const [row] = platformRows([plugin], []);
  const under = (kind: "app" | "tool" | "skill", query: string) => filteredRows([row!], { kind, query }, (one) => rowFields(t, one, "en", new Map()), () => "", "en").length;

  expect([under("app", ""), under("skill", ""), under("tool", ""), under("skill", "kit-notes")]).toEqual([1, 1, 0, 1]);
  expect(unlistedParts(plugin, [])).toHaveLength(1);
  expect(pluginAddress(plugin)).toEqual({ path: "/marketplace/plugin-1", query: { company: "3" } });
});

test("a role or a supervisor the reader is not told of is still said to use an item", () => {
  expect(usedLines(t, item({ usedByRole: true, supervisors: "administrator" }))).toEqual(["apps.label.used_by_a_role", "apps.label.used_by_admin_supervisors"]);
  expect(usedLines(t, item({ supervisors: "all", users: [{ kind: "supervisor", name: "agent-a", label: null }] }))).toEqual(['apps.label.used_by_supervisors {"names":"agent-a"}']);
});
