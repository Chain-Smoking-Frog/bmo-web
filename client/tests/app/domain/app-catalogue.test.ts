import { expect, test } from "bun:test";

import { filteredApps, injectionLines, injections, partChanges, relatedApps, reviewShown, shownText, sourceShown, untoldLessons, valuesText } from "../../../apps/web/app/domain/app-catalogue";

import { catalogueId } from "../../../apps/web/shared/app-catalogue";
import { catalogueAppOf } from "../../../apps/web/server/utils/app-catalogue";

import type { CatalogueApp, CatalogueExtension, CatalogueLesson, CatalogueListing, CataloguePart, CatalogueVersion } from "../../../apps/web/shared/app-catalogue";

// An item's text and its details as a reader meets them (docs/web.md, 「App catalogue」): a platform app's own name
// stands as its title as it is while its description is read as any other's, and a review or a source with nothing to
// show is not shown.

function item(over: Partial<CatalogueApp>): CatalogueApp {
  return {
    title: "Notes",
    description: "Keeps notes.",
    language: "en",
    titles: {},
    descriptions: {},
    machine: [],
    names: {},
    versions: [],
    review: { state: "written", report: "Reads nothing beyond its own data.", at: 1 },
    ...over
  } as CatalogueApp;
}

const VERSION = { version: "v1" } as Partial<CatalogueVersion> as CatalogueVersion;

test("a platform app's own name stands as its title, its description still the maker's to translate", () => {
  const shown = shownText(item({ names: { ja: "Notes in ja" } }), "ja");

  expect(shown).toMatchObject({ title: "Notes in ja", titleOwn: true, own: false, description: "Keeps notes." });
});

test("an item with no own name in the locale reads its title as its text does", () => {
  expect(shownText(item({}), "ja")).toMatchObject({ title: "Notes", titleOwn: false, own: false });
  expect(shownText(item({ titles: { ja: "Notes in ja" }, descriptions: { ja: "In ja." } }), "ja")).toMatchObject({ title: "Notes in ja", titleOwn: true, own: true, description: "In ja." });
});

test("a review shows where it waits, failed or has a report, never written with none", () => {
  expect(reviewShown(item({}))).toBe(true);
  expect(reviewShown(item({ review: { state: "pending", report: null, at: null } }))).toBe(true);
  expect(reviewShown(item({ review: { state: "failed", report: null, at: null } }))).toBe(true);
  expect(reviewShown(item({ review: { state: "written", report: null, at: null } }))).toBe(false);
  expect(reviewShown(item({ review: { state: "written", report: " ", at: null } }))).toBe(false);
});

test("a source shows only where the catalogue keeps a version", () => {
  expect(sourceShown(item({}))).toBe(false);
  expect(sourceShown(item({ versions: [VERSION] }))).toBe(true);
});

// What each injected value is: a built-in's values told by what its service's files say of them, a lesson by its text
// and situation, and a shared bundle's one thing by the item's own description.
const BUILT: CatalogueExtension = {
  publisher: "bmo",
  version: null,
  iconSvg: null,
  iconName: null,
  categories: [],
  repository: null,
  engines: {},
  dependencies: [],
  contributes: { apps: ["note"], tools: ["note", "other"], memory_packs: ["note.when"] },
  about: { apps: { note: "Keeping one's notes." }, tools: { note: "Find notes: The notes that match.\nKeep a note: One note written." } }
};
const LESSON: CatalogueLesson = { key: "note.when", type: "tip", text: "Keep notes with the note tool.", recallCondition: "a note to keep", importance: null };

test("each injected value is told by the extension, a lesson by its text, the rest by name alone", () => {
  const list = injections({ kind: "app", name: "note", extension: BUILT, memories: [LESSON], description: "Notes." });
  const value = (point: string, name: string) => list.find((one) => one.point === point)?.values.find((one) => one.name === name);

  expect(value("apps", "note")).toEqual({ name: "note", about: "Keeping one's notes.", when: null });
  expect(value("tools", "other")).toEqual({ name: "other", about: null, when: null });
  expect(value("memory_packs", "note.when")).toEqual({ name: "note.when", about: "Keep notes with the note tool.", when: "a note to keep" });
  expect(untoldLessons(list, [LESSON])).toEqual([]);

  const tools = list.find((one) => one.point === "tools")?.values ?? [];

  expect(valuesText(tools)).toBe("- `note` — Find notes: The notes that match.  \n  Keep a note: One note written.\n- `other`");
  expect(injectionLines((key) => key, list, [LESSON])).toEqual([
    "app_catalogue.label.kind_memory_pack",
    "- note.when: Keep notes with the note tool.",
    "app_catalogue.label.kind_tool",
    "- note: Find notes: The notes that match. Keep a note: One note written.",
    "- other",
    "app_catalogue.label.kind_app",
    "- note: Keeping one's notes."
  ]);
});

test("a shared bundle's one thing is told by the item's own description, its lessons read under it", () => {
  const list = injections({ kind: "skill", name: "minutes", extension: { ...BUILT, contributes: { skills: ["SKILL.md"] }, about: {} }, memories: [LESSON], description: "Turns a recording into a note." });

  expect(list.map((one) => [one.point, one.values])).toEqual([
    ["memory_packs", []],
    ["skills", [{ name: "SKILL.md", about: "Turns a recording into a note.", when: null }]]
  ]);
  expect(untoldLessons(list, [LESSON])).toEqual([LESSON]);
});

test("a record naming no parts reads as a plugin holding the one item its old fields tell of", () => {
  const read = catalogueAppOf({
    name: "note-taking",
    kind: "skill",
    descriptions: { en: "Takes notes." },
    permissions: { network: ["example.com"], secrets: [] },
    versions: [{ version: "v1", sharedAt: 20, permissions: { network: [], secrets: ["key"] } } as Partial<CatalogueVersion> as CatalogueVersion, { version: "v0", sharedAt: 10 } as Partial<CatalogueVersion> as CatalogueVersion]
  } as Partial<CatalogueApp> as CatalogueApp);

  expect(read.parts).toMatchObject([{ kind: "skill", name: "note-taking", descriptions: { en: "Takes notes." }, permissions: { network: ["example.com"] } }]);
  expect(read.versions[0]!.parts[0]!.permissions).toEqual({ network: [], secrets: ["key"] });
  expect(read).toMatchObject({ leftOut: [], sharedAt: 10, listing: { category: null, icon: null } });
});

test("a plugin holding several items keeps each and is no app", () => {
  const read = catalogueAppOf({ name: "kit", kind: "plugin", parts: [{ kind: "skill", name: "one" } as CataloguePart, { kind: "mcp", name: "two" } as CataloguePart] } as Partial<CatalogueApp> as CatalogueApp);

  expect(read.kind).toBe("plugin");
  expect(read.parts.map((part) => [part.kind, part.name])).toEqual([["skill", "one"], ["mcp", "two"]]);
  expect(injections({ ...read, description: "" }).map((one) => [one.point, one.values.map((value) => value.name)])).toEqual([["skills", ["one"]], ["mcp_servers", ["two"]]]);
});

test("a plugin's id carries a name with dashes", () => {
  expect(catalogueId("12-note-taking")).toBe(true);
  expect(catalogueId("12-kit-2")).toBe(true);
  for (const id of ["12", "12-2", "12-Kit", "12-kit/x"]) expect(catalogueId(id)).toBe(false);
});

function part(kind: CataloguePart["kind"], name: string, over: Partial<CataloguePart> = {}): CataloguePart {
  return { kind, name, permissions: { network: [], secrets: [] }, hooks: [], ...over } as Partial<CataloguePart> as CataloguePart;
}

function listed(id: string, category: string | null, parts: CataloguePart[], installs = 0): CatalogueApp {
  return { id, name: id, title: id, description: "", names: {}, titles: {}, descriptions: {}, machine: [], language: null, installs, sharedAt: null, withdrawn: null, parts, listing: { category, developer: null } as Partial<CatalogueListing> as CatalogueListing, extension: null } as Partial<CatalogueApp> as CatalogueApp;
}

test("the category and contents filters narrow the list together", () => {
  const apps = [
    listed("both", "development", [part("skill", "a"), part("mcp", "b")]),
    listed("skill-elsewhere", null, [part("skill", "a")]),
    listed("app-same", "development", [part("app", "a")])
  ];
  const shown = (category: "development" | "other", content: "skill" | "other") =>
    filteredApps(apps, { scope: "all", category, content, query: "", sort: "name" }).map((one) => one.id);

  expect(shown("development", "skill")).toEqual(["both"]);
  expect(shown("other", "skill")).toEqual(["skill-elsewhere"]);
  expect(shown("development", "other")).toEqual([]);
});

test("related plugins are those of the category first, then of a kind, by installs, at most four", () => {
  const self = listed("self", "development", [part("skill", "a")]);
  const apps = [
    self,
    listed("kind-popular", null, [part("skill", "a")], 90),
    listed("category-only", "development", [part("app", "a")], 1),
    listed("both", "development", [part("skill", "a")], 2),
    listed("unrelated", "design-media", [part("app", "a")], 99),
    listed("kind-second", null, [part("skill", "a")], 50),
    listed("kind-third", null, [part("skill", "a")], 40),
    { ...listed("withdrawn", "development", [part("skill", "a")], 99), withdrawn: 1 } as Partial<CatalogueApp> as CatalogueApp
  ];

  expect(relatedApps(apps, self).map((one) => one.id)).toEqual(["both", "category-only", "kind-popular", "kind-second"]);
  // Naming no category is no category shared.
  expect(relatedApps(apps, listed("none", null, [part("persona", "a")]))).toEqual([]);
});

test("an update tells what is added, removed and asked for beyond before", () => {
  const before = [part("skill", "kept", { hooks: ["Stop"] }), part("mcp", "gone")];
  const after = [
    part("skill", "kept", { hooks: ["Stop", "PreToolUse"], permissions: { network: ["a.example"], secrets: [] } }),
    part("app", "gone")
  ];
  const changes = partChanges(before, after);

  expect(changes.added.map((one) => `${one.kind}:${one.name}`)).toEqual(["app:gone"]);
  expect(changes.removed.map((one) => `${one.kind}:${one.name}`)).toEqual(["mcp:gone"]);
  expect(changes.grown.map((one) => [one.part.name, one.network, one.secrets, one.hooks])).toEqual([["kept", ["a.example"], [], ["PreToolUse"]]]);
});

test("a publisher's link is kept only over https", () => {
  const listing = { links: { documentation: "javascript:alert(1)", support: "http://a.example", website: "https://a.example", privacy: "not an address" } };

  expect(catalogueAppOf({ id: "app-a", name: "a", listing } as Partial<CatalogueApp> as CatalogueApp).listing.links).toEqual({ documentation: null, support: null, website: "https://a.example", privacy: null });
});
