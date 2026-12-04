import { expect, test } from "bun:test";

import { reviewShown, shownText, sourceShown } from "../../../apps/web/app/domain/app-catalogue";

import type { CatalogueApp, CatalogueVersion } from "../../../apps/web/shared/app-catalogue";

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

const VERSION = { version: "v1" } as CatalogueVersion;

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
