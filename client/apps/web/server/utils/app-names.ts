import { CONSOLE_LANGUAGES } from "#shared/languages";
import { wordingIn, WORDING_LANGUAGE } from "#shared/wording";

import { wordAt } from "./bundle-notices";
import { attachedService } from "./console-manifests";

import type { ConsoleLanguage } from "#shared/languages";

// A platform app's name in every console language (docs/web.md, 「App catalogue」): the name the sidebar reads, its
// bundle's words at the manifest's title, merged into the console's pack; for an app whose service brings no bundle,
// the pack's own name for it. The store shows it as it is, never through the translator.

// The pack's name of each platform app whose service brings no console bundle, by the app's key. An app with a bundle
// is named by its bundle's words and stands nowhere here.
const PACK_NAMES: Readonly<Record<string, string>> = {
  paint: "apps.label.name_paint",
  voice: "apps.label.name_voice",
  explorer: "apps.label.name_explorer",
  work: "apps.label.name_work"
};

/** The name an app's bundle gives it in a language, its source language's where it carries none there, or none. */
function bundleName(app: string, language: ConsoleLanguage): string | null {
  const bundle = attachedService(app);

  if (bundle === null) return null;

  const path = bundle.manifest.title.split(".");

  for (const words of [bundle.words[language], bundle.words[WORDING_LANGUAGE]]) {
    const said = words === undefined ? undefined : wordAt(words as Record<string, unknown>, path);

    if (typeof said === "string" && said !== "") return said;
  }

  return null;
}

/** A platform app's name in each console language, by its key: its bundle's, else the pack's; empty where neither
 * names it. */
export function platformAppNames(app: string): Record<string, string> {
  const key = Object.hasOwn(PACK_NAMES, app) ? PACK_NAMES[app] : undefined;
  const names: Record<string, string> = {};

  for (const language of CONSOLE_LANGUAGES) {
    const name = bundleName(app, language) ?? (key === undefined ? null : wordingIn(language)(key));

    if (name !== null) names[language] = name;
  }

  return names;
}
