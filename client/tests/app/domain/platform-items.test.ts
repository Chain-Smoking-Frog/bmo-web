import { expect, test } from "bun:test";

import { belongsTo, filteredRows, itemOriginals, itemTexts, makerLine, platformRows, usedLines } from "../../../apps/web/app/domain/platform-items";

import type { PlatformItem } from "../../../apps/web/shared/platform-items";

// The rows of the apps, tools and skills tab (docs/web.md, 「System and organisation」, the apps tab): what the kind and the
// search leave, and what a row says of who made an item and where it is used.

const t = (key: string, named?: Record<string, unknown>) => (named === undefined ? key : `${key} ${JSON.stringify(named)}`);

const item = (over: Partial<PlatformItem>): PlatformItem => ({
  kind: "tool",
  name: "space/one",
  title: null,
  titles: {},
  description: null,
  app: null,
  source: "tool-host",
  maker: null,
  system: false,
  users: [],
  ...over
});

const APP = item({ kind: "app", name: "app-a", source: "app", title: "Planner", app: { app: "app-a", title: "Planner", icon: null } });
const TOOL = item({ title: "Send", description: "Sends a letter.", app: APP.app });
const SKILL = item({ kind: "skill", name: "writing", source: "own", titles: { ko: "Titled" } });
const rows = platformRows([APP, TOOL, SKILL], [{ app: "app-a", title: "Planner", icon: null }]);
const found = (kind: "all" | "app" | "tool" | "skill", query: string, readings = new Map<string, string>()) =>
  filteredRows(rows, { kind, query }, "en", readings).map((row) => row.item.name);

test("a row is named by kind, source and name, and only an app's carries the node's switch", () => {
  expect(rows.map((row) => [row.key, row.switch?.app ?? null])).toEqual([
    ["app:app:app-a", "app-a"],
    ["tool:tool-host:space/one", null],
    ["skill:own:writing", null]
  ]);
});

test("the list narrows to a kind and finds by name and description, as filed and as read", () => {
  expect(found("all", "")).toEqual(["app-a", "space/one", "writing"]);
  expect(found("skill", "")).toEqual(["writing"]);
  expect(found("all", " LETTER ")).toEqual(["space/one"]);
  expect(found("app", "letter")).toEqual([]);
  expect(found("all", "space/")).toEqual(["space/one"]);
  expect(found("all", "parcel")).toEqual([]);
  expect(found("all", "parcel", new Map([["Sends a letter.", "Sends a parcel."]]))).toEqual(["space/one"]);
});

test("a reading is asked of descriptions and of titles the locale lacks, never of an app's title", () => {
  expect(itemOriginals([APP, TOOL, item({ title: "Held", titles: { en: "Held" } })], "en")).toEqual(["Send", "Sends a letter."]);
  expect(itemTexts(TOOL, "en", new Map([["Send", "Post"]]))).toEqual({ title: "Post", description: "Sends a letter." });
  expect(itemTexts(SKILL, "ko", new Map())).toEqual({ title: "Titled", description: null });
  expect(itemTexts(item({}), "en", new Map()).title).toBe("space/one");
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
