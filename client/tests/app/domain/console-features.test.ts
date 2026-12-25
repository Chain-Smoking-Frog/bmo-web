import { expect, test } from "bun:test";

import { EVERY_FEATURE, featuresFrom } from "../../../apps/web/shared/console-features";
import { featureLeftOut, featuredScreens, SCREENS, screensWithBundles } from "../../../apps/web/app/domain/screens";

// The deployment's features (docs/web.md, 「The console's features」): what a features file leaves out of the
// console's own screens, their addresses and a person's permissions tab, and a console that stands whole unless a
// file says otherwise.

const PERSONAL = featuresFrom({ organizations: false });

test("a feature stands unless the file says false", () => {
  expect(featuresFrom(undefined)).toEqual(EVERY_FEATURE);
  expect(featuresFrom({ organizations: "no" })).toEqual(EVERY_FEATURE);
  expect(featuresFrom({ organizations: false, stray: false })).toEqual({ ...EVERY_FEATURE, organizations: false });
});

test("a whole console shows every screen of its own", () => {
  expect(featuredScreens(EVERY_FEATURE)).toEqual([...SCREENS]);
});

test("a personal install's console leaves out the organisation for a member; the administrator keeps the merged screen and its platform settings", () => {
  expect(screensWithBundles([], featuredScreens(PERSONAL)).map((screen) => screen.to).sort()).toEqual(["/db", "/documents", "/monitor", "/pipelines"]);
  expect(screensWithBundles([], featuredScreens(PERSONAL, SCREENS, true)).map((screen) => screen.to).sort()).toEqual(["/db", "/documents", "/monitor", "/organization", "/pipelines"]);
});

test("an address under a screen left out is left out; the administrator keeps the systems-and-organisation screen, not the marketplace", () => {
  expect(featureLeftOut(PERSONAL, "/organization")).toBe(true);
  for (const path of ["/", "/db", "/monitor", "/cards", "/rooms/1", "/organizer"]) expect(featureLeftOut(PERSONAL, path)).toBe(false);
  expect(featureLeftOut(PERSONAL, "/organization", true)).toBe(false);
  for (const path of ["/marketplace", "/marketplace/1-notes"]) expect(featureLeftOut(PERSONAL, path, true)).toBe(true);
  expect(featureLeftOut(EVERY_FEATURE, "/organization")).toBe(false);
});
