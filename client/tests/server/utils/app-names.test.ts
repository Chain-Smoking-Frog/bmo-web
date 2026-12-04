import { afterEach, expect, test } from "bun:test";

import { platformAppNames } from "../../../apps/web/server/utils/app-names";
import { attachBundles } from "../../../apps/web/server/utils/console-manifests";
import { wordingIn } from "../../../apps/web/shared/wording";
import { manifestOf } from "../../support/console-manifest";

// A platform app's name in every console language (docs/web.md, 「App catalogue」): its bundle's words at the
// manifest's title, the source language's where a language carries none, and the console's own pack for an app whose
// service brings no bundle.

afterEach(() => attachBundles([]));

test("names an app by its bundle's words in each language, the source's where one carries none", () => {
  attachBundles([
    {
      manifest: manifestOf("unit-a"),
      unit: { address: "http://127.0.0.1:1", token: null },
      words: { ko: { "unit-a": { title: "Unit A in ko" } }, en: { "unit-a": { title: "Unit A in en" } } }
    }
  ]);

  expect(platformAppNames("unit-a")).toEqual({ ko: "Unit A in ko", en: "Unit A in en", ja: "Unit A in ko", "zh-CN": "Unit A in ko" });
});

test("names an app that brings no bundle by the console's pack, in each language", () => {
  expect(platformAppNames("paint")).toEqual({
    ko: wordingIn("ko")("apps.label.name_paint"),
    en: wordingIn("en")("apps.label.name_paint"),
    ja: wordingIn("ja")("apps.label.name_paint"),
    "zh-CN": wordingIn("zh-CN")("apps.label.name_paint")
  });
});

test("names no app that neither a bundle nor the pack names", () => {
  expect(platformAppNames("unit-b")).toEqual({});
});
