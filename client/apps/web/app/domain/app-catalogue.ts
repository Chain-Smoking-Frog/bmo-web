import { CATALOGUE_CATEGORIES, sharedWith } from "#shared/app-catalogue";

import type { Catalogue, CatalogueApp, CatalogueCategory, CatalogueExtension, CatalogueKind, CatalogueLeftOut, CatalogueLesson, CatalogueLinks, CataloguePart, CataloguePreview, CatalogueServer, PluginKind, RegistryVerdictState, ShareScope } from "#shared/app-catalogue";
import type { Translate } from "#shared/wording";

// The app catalogue screen's reading of what it shows (docs/web.md, 「App catalogue」): the line under an app's name,
// its state marks, the filter by whom it is shared with, and a source file as a code block.

/** The filters of the catalogue's list: every app, or those shared with one scope, or directly with someone. */
export const CATALOGUE_FILTERS = ["all", "team", "heads", "company", "direct"] as const;

export type CatalogueFilter = (typeof CATALOGUE_FILTERS)[number];

/** The pack's word for each filter, which is a share scope's word but for the whole list's. */
export const FILTER_WORDS: Readonly<Record<CatalogueFilter, string>> = {
  all: "app_catalogue.label.scope_all",
  team: "app_catalogue.label.scope_team",
  heads: "app_catalogue.label.scope_heads",
  company: "app_catalogue.label.scope_company",
  direct: "app_catalogue.label.scope_direct"
};

/** What the list can be narrowed to by what a plugin holds: every plugin, or those holding an app, a skill, an MCP server
 * or anything else. */
export const CONTENT_FILTERS = ["all", "app", "skill", "mcp", "other"] as const;

export type ContentFilter = (typeof CONTENT_FILTERS)[number];

export const CONTENT_WORDS: Readonly<Record<ContentFilter, string>> = {
  all: "app_catalogue.label.kind_all",
  app: "app_catalogue.label.kind_app",
  skill: "app_catalogue.label.kind_skill",
  mcp: "app_catalogue.label.kind_mcp",
  other: "app_catalogue.label.content_other"
};

/** The pack's word for each kind of item a plugin holds, and for a plugin of several. */
export const KIND_WORDS: Readonly<Record<PluginKind, string>> = {
  plugin: "app_catalogue.label.kind_plugin",
  persona: "app_catalogue.label.kind_persona",
  "memory-pack": "app_catalogue.label.kind_memory_pack",
  "system-prompt": "app_catalogue.label.kind_system_prompt",
  app: "app_catalogue.label.kind_app",
  skill: "app_catalogue.label.kind_skill",
  mcp: "app_catalogue.label.kind_mcp"
};

/** The categories the list can be narrowed to, `other` standing for a plugin naming none. */
export const CATEGORY_FILTERS = ["all", ...CATALOGUE_CATEGORIES, "other"] as const;

export type CategoryFilter = (typeof CATEGORY_FILTERS)[number];

/** The orders the list stands in. */
export const SORTS = ["popular", "newest", "name"] as const;

export type CatalogueSort = (typeof SORTS)[number];

export const SORT_WORDS: Readonly<Record<CatalogueSort, string>> = {
  popular: "app_catalogue.label.sort_popular",
  newest: "app_catalogue.label.sort_newest",
  name: "app_catalogue.label.sort_name"
};

/** The pack's word for each category, `other` standing for none. */
export const CATEGORY_WORDS: Readonly<Record<CatalogueCategory | "other" | "all", string>> = {
  all: "app_catalogue.label.category_all",
  "files-documents": "app_catalogue.label.category_files_documents",
  communication: "app_catalogue.label.category_communication",
  productivity: "app_catalogue.label.category_productivity",
  "data-analysis": "app_catalogue.label.category_data_analysis",
  development: "app_catalogue.label.category_development",
  "design-media": "app_catalogue.label.category_design_media",
  "business-operations": "app_catalogue.label.category_business_operations",
  "research-learning": "app_catalogue.label.category_research_learning",
  utilities: "app_catalogue.label.category_utilities",
  other: "app_catalogue.label.category_other"
};

/** The pack's word for each thing a bundle holds that is neither installed nor run. */
export const LEFT_OUT_WORDS: Readonly<Record<"hook" | "command" | "agent" | "mcp" | "lsp", string>> = {
  hook: "app_catalogue.label.left_out_hook",
  command: "app_catalogue.label.left_out_command",
  agent: "app_catalogue.label.left_out_agent",
  mcp: "app_catalogue.label.left_out_mcp",
  lsp: "app_catalogue.label.left_out_lsp"
};

/** One thing left out, as a line: its kind's word where the console knows it, and its name. */
export function leftOutLine(t: Translate, one: CatalogueLeftOut): string {
  const word = (LEFT_OUT_WORDS as Readonly<Record<string, string>>)[one.kind];

  return `${word === undefined ? one.kind : t(word)} · ${one.name}`;
}

/** The pack's word for each thing a plugin's page and its listing's form name. */
export const LISTING_WORDS = {
  name: "app_catalogue.label.listing_name",
  summary: "app_catalogue.label.listing_summary",
  details: "app_catalogue.label.listing_details",
  icon: "app_catalogue.label.listing_icon",
  category: "app_catalogue.label.category",
  developer: "app_catalogue.label.developer",
  registered: "app_catalogue.label.registered",
  contents: "app_catalogue.label.contents",
  leftOut: "app_catalogue.label.left_out"
} as const;

export const LINK_WORDS: Readonly<Record<keyof CatalogueLinks, string>> = {
  documentation: "app_catalogue.label.link_documentation",
  support: "app_catalogue.label.link_support",
  website: "app_catalogue.label.link_website",
  privacy: "app_catalogue.label.link_privacy"
};

/** The points an item injects into the platform at, in the order an injection list reads them: the kinds an item
 * reaches. */
export const POINT_ORDER = ["personas", "memory_packs", "system_prompts", "tools", "apps", "skills", "mcp_servers"] as const;

export type InjectionPoint = (typeof POINT_ORDER)[number];

/** What a reader is told of each point before an install: the word it is shown under, its icon, what such a thing is
 * and what installing puts into the platform there. */
export const POINT_TEXTS: Readonly<Record<InjectionPoint, { word: string; icon: string; what: string; injects: string }>> = {
  personas: {
    word: "app_catalogue.label.kind_persona",
    icon: "i-material-symbols-face-2-outline",
    what: "app_catalogue.message.inject_personas_what",
    injects: "app_catalogue.message.inject_personas"
  },
  memory_packs: {
    word: "app_catalogue.label.kind_memory_pack",
    icon: "i-material-symbols-psychology-outline",
    what: "app_catalogue.message.inject_memory_packs_what",
    injects: "app_catalogue.message.inject_memory_packs"
  },
  system_prompts: {
    word: "app_catalogue.label.kind_system_prompt",
    icon: "i-material-symbols-terminal-outline",
    what: "app_catalogue.message.inject_system_prompts_what",
    injects: "app_catalogue.message.inject_system_prompts"
  },
  tools: {
    word: "app_catalogue.label.kind_tool",
    icon: "i-material-symbols-build-outline",
    what: "app_catalogue.message.inject_tools_what",
    injects: "app_catalogue.message.inject_tools"
  },
  apps: {
    word: "app_catalogue.label.kind_app",
    icon: "i-material-symbols-widgets-outline",
    what: "app_catalogue.message.inject_apps_what",
    injects: "app_catalogue.message.inject_apps"
  },
  skills: {
    word: "app_catalogue.label.kind_skill",
    icon: "i-material-symbols-menu-book-outline",
    what: "app_catalogue.message.inject_skills_what",
    injects: "app_catalogue.message.inject_skills"
  },
  mcp_servers: {
    word: "app_catalogue.label.kind_mcp",
    icon: "i-material-symbols-hub-outline",
    what: "app_catalogue.message.inject_mcp_servers_what",
    injects: "app_catalogue.message.inject_mcp_servers"
  }
};

/** The point an item of each kind injects at where its manifest names none. */
export const KIND_POINTS: Readonly<Record<CatalogueKind, InjectionPoint>> = {
  app: "apps",
  skill: "skills",
  mcp: "mcp_servers",
  persona: "personas",
  "system-prompt": "system_prompts",
  "memory-pack": "memory_packs"
};

/** One value an item puts at a point: the name it stands under, what it is where that is told — the tool host's
 * reading of the item's own files, a lesson's text, or the item's own description for the one thing a shared bundle
 * carries — and, of a lesson, the situation that calls for it. */
export interface InjectedValue {
  name: string;
  about: string | null;
  when: string | null;
}

/** One point an item injects at, with the values it puts there: its bundle's paths or a built-in's names. */
export interface Injection {
  point: InjectionPoint;
  values: InjectedValue[];
}

/** What an item injects into the platform: one entry per point its manifest names, in the order the list reads them,
 * a point naming nothing and one the console does not know left out. An item whose manifest names none injects at its
 * own kind's point under its own name; one carrying lessons injects them as a memory pack, and an MCP item its server,
 * whatever its manifest says. Each value is told by what the extension says of it, else by the lesson of its key,
 * else, at the item's own kind's point, by the item's own description, since a shared bundle carries one item. */
export function injections(item: {
  kind: PluginKind;
  name: string;
  extension: CatalogueExtension | null;
  memories: CatalogueLesson[];
  description?: string;
  // What a plugin holds, which alone tells where one of several items injects.
  parts?: readonly { kind: CatalogueKind; name: string }[];
}): Injection[] {
  const named = item.extension?.contributes ?? {};
  const listed = POINT_ORDER.filter((point) => (named[point] ?? []).length > 0);
  const own = item.kind === "plugin" ? null : KIND_POINTS[item.kind];
  const held = (point: InjectionPoint) => (item.parts ?? []).filter((part) => KIND_POINTS[part.kind] === point).map((part) => part.name);
  const points = listed.length > 0 ? listed : own === null ? POINT_ORDER.filter((point) => held(point).length > 0) : [own];
  // Lessons are a memory pack's, and an MCP item's connection an MCP server's, whatever the manifest names.
  const carried = [
    ...points,
    ...(item.memories.length > 0 && !points.includes("memory_packs") ? (["memory_packs"] as const) : []),
    ...(item.kind === "mcp" && !points.includes("mcp_servers") ? (["mcp_servers"] as const) : [])
  ];
  const described = (item.description ?? "").trim();
  const told = (point: InjectionPoint, name: string): InjectedValue => {
    const lesson = point === "memory_packs" ? item.memories.find((one) => one.key === name) : undefined;
    const about = item.extension?.about?.[point]?.[name]?.trim() || lesson?.text.trim() || (point === own && described !== "" ? described : "");

    return { name, about: about === "" ? null : about, when: lesson?.recallCondition.trim() || null };
  };

  return POINT_ORDER.filter((point) => carried.includes(point)).map((point) => ({
    point,
    values: (listed.length > 0 ? (named[point] ?? []) : own === null ? held(point) : point === own ? [item.name] : []).map((name) => told(point, name))
  }));
}

/** The lessons no value of the memory pack point is told by: a shared pack's, whose value is its file, read whole
 * under the values. */
export function untoldLessons(list: readonly Injection[], lessons: readonly CatalogueLesson[]): CatalogueLesson[] {
  const keys = new Set(list.filter((one) => one.point === "memory_packs").flatMap((one) => one.values.map((value) => value.name)));

  return lessons.filter((lesson) => !keys.has(lesson.key));
}

/** Whether any value of a point is told: then the values read as a list of what each is, else as their names. */
export function valuesTold(values: readonly InjectedValue[]): boolean {
  return values.some((value) => value.about !== null);
}

/** A point's values as one markdown list, each name with what it is and, of a lesson, the situation that calls for
 * it: read as one text through the translator, as the lessons are. */
export function valuesText(values: readonly InjectedValue[]): string {
  const line = (text: string) => text.replace(/[ \t]+/g, " ").trim();
  const indented = (text: string) =>
    text
      .split("\n")
      .map(line)
      .filter((one) => one !== "")
      .join("  \n  ");

  return values
    .map((value) => {
      const head = `- \`${value.name}\``;
      const about = value.about === null ? "" : ` — ${indented(value.about)}`;
      const when = value.when === null ? "" : `  \n  _${line(value.when)}_`;

      return `${head}${about}${when}`;
    })
    .join("\n");
}

/** The injections as the question before an install says them: a point's word and its values on one line, or, where
 * its values are told, the word and then each value with what it is on a line of its own; a memory pack's lessons no
 * value tells each on a line of its own under it. */
export function injectionLines(t: Translate, list: readonly Injection[], lessons: readonly CatalogueLesson[] = []): string[] {
  const flat = (text: string) => text.replace(/\s+/g, " ").trim();
  const untold = untoldLessons(list, lessons);

  return list.flatMap((one) => [
    ...(valuesTold(one.values)
      ? [t(POINT_TEXTS[one.point].word), ...one.values.map((value) => `- ${[value.name, value.about === null ? "" : flat(value.about)].filter((part) => part !== "").join(": ")}`)]
      : [[t(POINT_TEXTS[one.point].word), one.values.map((value) => value.name).join(", ")].filter((part) => part !== "").join(": ")]),
    ...(one.point === "memory_packs" ? untold.map((lesson) => `- ${lesson.text}`) : [])
  ]);
}

/** What a preview shows of an item not yet kept, wherever it was read from. */
export type PreviewedItem = Pick<CataloguePreview, "kind" | "name" | "title" | "description" | "readme" | "permissions" | "memories" | "extension" | "listing" | "parts">;

/** A previewed item's text for a reader of a locale: the one string, that locale's, else the first. */
export function previewText(said: string | Record<string, string>, locale: string): string {
  return typeof said === "string" ? said : (said[locale] ?? Object.values(said)[0] ?? "");
}

/** What a previewed item injects, its description read in the reader's locale. */
export function previewInjections(preview: PreviewedItem, locale: string): Injection[] {
  return injections({ ...preview, description: previewText(preview.description, locale) });
}

/** The pack's word and the colour of each verdict a registry's scan gives. */
export const VERDICT_WORDS: Readonly<Record<RegistryVerdictState, string>> = {
  clean: "app_catalogue.label.verdict_clean",
  suspicious: "app_catalogue.label.verdict_suspicious",
  malicious: "app_catalogue.label.verdict_malicious",
  unscanned: "app_catalogue.label.verdict_unscanned"
};

export const VERDICT_COLOURS: Readonly<Record<RegistryVerdictState, "success" | "warning" | "error" | "neutral">> = {
  clean: "success",
  suspicious: "warning",
  malicious: "error",
  unscanned: "neutral"
};

/** The icon each kind is marked by, wherever an item of it stands. */
export const KIND_ICONS: Readonly<Record<PluginKind, string>> = {
  plugin: "i-material-symbols-extension-outline",
  app: "i-material-symbols-widgets-outline",
  skill: "i-material-symbols-menu-book-outline",
  mcp: "i-material-symbols-hub-outline",
  persona: "i-material-symbols-face-2-outline",
  "system-prompt": "i-material-symbols-terminal-outline",
  "memory-pack": "i-material-symbols-psychology-outline"
};

/** The icon an item is shown by: its listing's own, else its manifest's, SVG text or the name of one the screen draws,
 * else the one every item of its kind is marked by. */
export function itemIcon(app: { kind: PluginKind; extension: CatalogueExtension | null; listing?: { icon: { svg: string | null; name: string | null } | null } }): {
  name: string;
  svg: string | null;
} {
  const own = app.listing?.icon ?? { svg: app.extension?.iconSvg ?? null, name: app.extension?.iconName ?? null };

  return { name: own.name ?? KIND_ICONS[app.kind], svg: own.svg };
}

/** An item's text as a reader of a locale reads it: the locale's own where the item carries it, else the maker's, and
 * whether it is the locale's own — so the maker's is read through the translator on view — and whether a translation
 * wrote it. A platform app's own name in the locale stands as its title as it is, its description read as any other's;
 * `titleOwn` says whether the title is read as it stands. */
export interface ShownText {
  title: string;
  description: string;
  own: boolean;
  titleOwn: boolean;
  machine: boolean;
}

export function shownText(app: CatalogueApp, locale: string): ShownText {
  const name = app.names[locale];
  const title = app.titles[locale];
  const description = app.descriptions[locale];
  const carried = title !== undefined || description !== undefined;
  const own = carried || app.language === locale;

  return {
    title: name ?? title ?? app.title,
    description: description ?? (carried ? "" : app.description),
    own,
    titleOwn: name !== undefined || own,
    machine: carried && app.machine.includes(locale)
  };
}

/** Whether an item has a review to show: one waiting or failed says so, and one written shows its report, so a written
 * review with no report, as a built-in's is, shows nothing. */
export function reviewShown(app: CatalogueApp): boolean {
  return app.review.state !== "written" || (app.review.report ?? "").trim() !== "";
}

/** Whether an item has a source to read: a version the catalogue keeps; a built-in keeps none. */
export function sourceShown(app: CatalogueApp): boolean {
  return app.versions.length > 0;
}

/** The pack's sentence for each kind of notice, naming its app. */
export const NOTICE_WORDS: Readonly<Record<"shared" | "update" | "approval", string>> = {
  shared: "app_catalogue.label.notice_shared",
  update: "app_catalogue.label.notice_update",
  approval: "app_catalogue.label.notice_approval"
};

/** The question each asked act on an app puts: its title, what it does, and the word that goes through. */
export const ASKED_ACTS: Readonly<Record<"clone" | "uninstall" | "withdraw" | "promote", { title: string; effect: string; confirm: string }>> = {
  clone: { title: "app_catalogue.title.clone", effect: "app_catalogue.message.clone_effect", confirm: "app_catalogue.action.clone" },
  uninstall: { title: "app_catalogue.title.uninstall", effect: "app_catalogue.message.uninstall_effect", confirm: "common.action.delete" },
  withdraw: { title: "app_catalogue.title.withdraw", effect: "app_catalogue.message.withdraw_effect", confirm: "app_catalogue.action.withdraw" },
  promote: { title: "app_catalogue.title.promote", effect: "app_catalogue.message.promote_effect", confirm: "app_catalogue.action.promote" }
};

/** A person by their name where the reader's company names them, else by their account in the monospace face's
 * stead. */
export function personName(catalogue: Catalogue, account: string): string {
  return catalogue.people[account] ?? account;
}

/** Who stands behind a plugin: the developer its listing names, else the publisher of its manifest, else the
 * platform's own built-in service or the person who made it. */
export function developerName(catalogue: Catalogue, app: CatalogueApp): string {
  return app.listing.developer ?? app.extension?.publisher ?? (app.builtIn ? app.maker : personName(catalogue, app.maker));
}

/** What a plugin holds, counted by kind, in the order the kinds are first held. */
export function contentsLine(t: Translate, parts: readonly CataloguePart[]): string {
  const counts = new Map<CataloguePart["kind"], number>();

  for (const part of parts) counts.set(part.kind, (counts.get(part.kind) ?? 0) + 1);

  return [...counts].map(([kind, count]) => `${t(KIND_WORDS[kind])} ${count.toLocaleString()}`).join(" · ");
}

/** A text kept by locale as a reader meets it: the reader's own locale's, else the language it was written in, else
 * the first; `own` says whether it is the reader's locale's, so another is read through the translator on view. */
export function localized(texts: Record<string, string>, locale: string, language: string | null): { text: string; own: boolean } {
  const held = texts[locale];

  if (held !== undefined) return { text: held, own: true };

  return { text: (language === null ? undefined : texts[language]) ?? Object.values(texts)[0] ?? "", own: language === locale };
}

/** How an MCP server connects, as rows of a list of properties. */
export function connectionRows(t: Translate, server: CatalogueServer): { label: string; value: string; mono?: boolean }[] {
  if (server.transport === "local") {
    return [
      { label: t("app_catalogue.label.transport"), value: t("app_catalogue.label.transport_local") },
      { label: t("app_catalogue.label.command"), value: server.command.join(" "), mono: true }
    ];
  }

  const auth = { none: "app_catalogue.label.auth_none", bearer: "app_catalogue.label.auth_bearer", header: "app_catalogue.label.auth_header" }[server.auth];

  return [
    { label: t("app_catalogue.label.transport"), value: t("app_catalogue.label.transport_remote") },
    { label: t("app_catalogue.label.address"), value: server.url, mono: true },
    { label: t("app_catalogue.label.auth"), value: t(auth, { header: server.header ?? "" }) },
    ...(server.secret === null ? [] : [{ label: t("app_catalogue.label.secret"), value: server.secret, mono: true }])
  ];
}

/** One item a newer version asks more for: the addresses, secrets and hook events it did not ask before. */
export interface GrownPart {
  part: CataloguePart;
  network: string[];
  secrets: string[];
  hooks: string[];
}

/** What a newer version changes of what a plugin holds, its items told apart by kind and name. */
export function partChanges(before: readonly CataloguePart[], after: readonly CataloguePart[]): { added: CataloguePart[]; removed: CataloguePart[]; grown: GrownPart[] } {
  const keyed = (parts: readonly CataloguePart[]) => new Map(parts.map((part) => [`${part.kind}:${part.name}`, part]));
  const held = keyed(before);
  const next = keyed(after);
  const more = (now: readonly string[], was: readonly string[]) => now.filter((one) => !was.includes(one));

  return {
    added: after.filter((part) => !held.has(`${part.kind}:${part.name}`)),
    removed: before.filter((part) => !next.has(`${part.kind}:${part.name}`)),
    grown: after.flatMap((part) => {
      const was = held.get(`${part.kind}:${part.name}`);

      if (was === undefined) return [];

      const grown = {
        part,
        network: more(part.permissions.network, was.permissions.network),
        secrets: more(part.permissions.secrets, was.permissions.secrets),
        hooks: more(part.hooks, was.hooks)
      };

      return grown.network.length + grown.secrets.length + grown.hooks.length > 0 ? [grown] : [];
    })
  };
}

/** A state an app's row marks by an icon, its words its tooltip. */
export interface StateMark {
  key: string;
  label: string;
  icon: string;
  tone: string;
}

/** The state marks an app's row carries, in the order they are read. */
export function stateMarks(t: Translate, app: CatalogueApp, locale: string): StateMark[] {
  const marks: StateMark[] = [];

  if (shownText(app, locale).machine) marks.push({ key: "machine", label: t("app_catalogue.label.machine"), icon: "i-material-symbols-translate", tone: "text-muted" });
  if (app.withdrawn !== null) marks.push({ key: "withdrawn", label: t("app_catalogue.label.withdrawn"), icon: "i-material-symbols-block", tone: "text-error" });
  if (app.approval.required && !app.approval.approved) {
    marks.push({ key: "approval", label: t("app_catalogue.label.awaiting_approval"), icon: "i-material-symbols-hourglass-outline", tone: "text-warning" });
  }
  // A newer version in the catalogue, a repository that has moved past the pinned commit and a registry that has a
  // newer version are the one state a reader acts on, so they stand as one mark.
  if (app.updateWaiting || app.origin?.waiting === true || app.registryOrigin?.waiting === true) {
    marks.push({ key: "update", label: t("app_catalogue.label.update_waiting"), icon: "i-material-symbols-upgrade", tone: "text-primary" });
  }
  if (app.builtIn) {
    const off = app.on === false;

    marks.push({
      key: "built-in",
      label: t(off ? "app_catalogue.label.built_in_off" : "app_catalogue.label.built_in"),
      icon: off ? "i-material-symbols-power-settings-new" : "i-material-symbols-bolt",
      tone: off ? "text-muted" : "text-primary"
    });
  }

  if (app.installed !== null) {
    const label = t(app.installed.how === "unit" ? "app_catalogue.label.installed_unit" : "app_catalogue.label.installed");

    marks.push({ key: "installed", label, icon: "i-material-symbols-download-done", tone: "text-muted" });
  }

  return marks;
}

/** What the list is narrowed to and the order it stands in. */
export interface CatalogueView {
  scope: CatalogueFilter;
  category: CategoryFilter;
  content: ContentFilter;
  query: string;
  sort: CatalogueSort;
}

function holds(app: CatalogueApp, content: ContentFilter): boolean {
  if (content === "all") return true;
  if (content === "other") return app.parts.some((part) => part.kind !== "app" && part.kind !== "skill" && part.kind !== "mcp");

  return app.parts.some((part) => part.kind === content);
}

/** The plugins a view leaves, in its order, ties by their titles as the reader's locale reads them; the search matches
 * the maker's text and the locale's alike. */
export function filteredApps(apps: readonly CatalogueApp[], view: CatalogueView, locale = ""): CatalogueApp[] {
  const words = view.query.trim().toLowerCase();
  const titled = (app: CatalogueApp) => shownText(app, locale).title;
  const ordered: Record<CatalogueSort, (one: CatalogueApp, other: CatalogueApp) => number> = {
    popular: (one, other) => other.installs - one.installs,
    // One whose first sharing is not recorded stands last.
    newest: (one, other) => (other.sharedAt ?? 0) - (one.sharedAt ?? 0),
    name: () => 0
  };

  return apps
    .filter((app) => view.scope === "all" || sharedWith(app, view.scope as ShareScope | "direct"))
    .filter((app) => view.category === "all" || (app.listing.category ?? "other") === view.category)
    .filter((app) => holds(app, view.content))
    .filter((app) => {
      const shown = shownText(app, locale);

      const developer = [app.listing.developer ?? "", app.extension?.publisher ?? ""];

      return words === "" || [app.title, app.description, app.name, shown.title, shown.description, ...developer].some((text) => text.toLowerCase().includes(words));
    })
    .toSorted((one, other) => ordered[view.sort](one, other) || titled(one).localeCompare(titled(other)));
}

/** Up to four plugins related to one: those of its category first, then those holding a kind it holds, then by
 * installs. A plugin naming no category shares none, and one sharing neither is not related. */
export function relatedApps(apps: readonly CatalogueApp[], app: CatalogueApp): CatalogueApp[] {
  const kinds = new Set(app.parts.map((part) => part.kind));
  const category = (other: CatalogueApp) => Number(app.listing.category !== null && other.listing.category === app.listing.category);
  const kind = (other: CatalogueApp) => Number(other.parts.some((part) => kinds.has(part.kind)));

  return apps
    .filter((other) => other.id !== app.id && other.withdrawn === null && (category(other) > 0 || kind(other) > 0))
    .toSorted((one, other) => category(other) - category(one) || kind(other) - kind(one) || other.installs - one.installs)
    .slice(0, 4);
}

// The language a code block of a file is coloured as, by its extension.
const LANGUAGES: Readonly<Record<string, string>> = {
  ts: "ts",
  js: "js",
  mjs: "js",
  py: "py",
  rs: "rust",
  sh: "bash",
  toml: "toml",
  json: "json",
  md: "md",
  vue: "html",
  html: "html",
  css: "css",
  yaml: "yaml",
  yml: "yaml"
};

/** A source file as a fenced code block of its language, the fence longer than any run of backticks inside it. */
export function sourceBlock(path: string, text: string): string {
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((run) => run[0].length));
  const fence = "`".repeat(longest + 1);

  return `${fence}${LANGUAGES[extension] ?? ""}\n${text}\n${fence}`;
}

/** A memory pack as one markdown list, each lesson its instruction on a line of its own with the situation that calls
 * for it in italics under it; a lesson's own breaks are read as spaces, so no lesson stands as two. */
export function lessonsText(lessons: readonly CatalogueLesson[]): string {
  const line = (text: string) => text.replace(/\s+/g, " ").trim();

  return lessons.map((lesson) => `- ${line(lesson.text)}  \n  _${line(lesson.recallCondition)}_`).join("\n");
}
