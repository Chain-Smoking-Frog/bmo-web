import { expect, spyOn, test } from "bun:test";
import { ref } from "vue";

import { globalsRestoredAfter } from "../support/globals";

import { consolePanels } from "../../apps/web/app/domain/panel-lend";
import { pageReaches, screenOf } from "../../apps/web/server/utils/console-manifests";
import { manifestOf } from "../support/console-manifest";

// A bundle that offers panels has them drawn on other bundles' screens, so its service is reached from those pages;
// a service that offers none stays closed to a page whose manifest does not name it (docs/web.md, 「Screens a unit
// brings」).

globalsRestoredAfter(["window"]);

const unit = { address: "http://unit.invalid", token: "token-a" };
const bundleOf = (name: string, over: Record<string, unknown> = {}) => ({ manifest: manifestOf(name, over), unit, words: {} });

const host = bundleOf("unit-a");
const plain = bundleOf("unit-b");
const offering = bundleOf("unit-c", { entry: false, panels: [{ place: "owner-settings", name: "presets", title: "unit-c.presets", icon: "i-material-symbols-circle" }] });

test("another bundle's page calls a service with panels and no other it does not name", () => {
  expect(pageReaches(host, offering, "POST", "/api/presets")).toBe(true);
  expect(pageReaches(host, plain, "POST", "/api/presets")).toBe(false);
  expect(pageReaches(host, plain, "GET", "/api/presets")).toBe(false);
});

test("a reader's screen carries its panels under the offering service, and a share page none", () => {
  expect(screenOf(offering, "/", "member").panels?.map((panel) => `${panel.service} ${panel.name}`)).toEqual(["unit-c presets"]);
  expect(screenOf(offering, "/", null).panels).toBeUndefined();
});

test("a panel whose bundle does not load is the only one left out", async () => {
  Reflect.set(globalThis, "window", {});
  const said = spyOn(console, "error").mockImplementation(() => {});
  const screenWithPanel = (name: string) => ({
    ...screenOf(offering, "/", "member"),
    name,
    module: `/${name}.js`,
    panels: [{ service: name, place: "owner-settings", name: "presets", title: `${name}.presets`, icon: "i-material-symbols-circle" }]
  });
  const offer = consolePanels(ref([screenWithPanel("broken"), screenWithPanel("loads")]), async (screen) => {
    if (screen.name === "broken") throw new Error("not served");

    return { routes: [], panels: { presets: {} } };
  });
  const drawn = offer.at("owner-settings");

  expect(drawn.value).toEqual([]);
  await Bun.sleep(0);
  expect(drawn.value.map((panel) => panel.service)).toEqual(["loads"]);
  expect(said).toHaveBeenCalledTimes(1);
  said.mockRestore();
});
