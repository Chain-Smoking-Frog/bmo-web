import { sharedWith } from "#shared/app-catalogue";

import type { Catalogue, CatalogueApp, CatalogueCategory, CatalogueExtension, CatalogueKind, CatalogueLesson, CatalogueLinks, CataloguePreview, PluginKind, RegistryVerdictState, ShareScope } from "#shared/app-catalogue";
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

/** The filters of the catalogue's list by kind: every item, those of one kind, or the platform's own built-ins. */
export const KIND_FILTERS = ["all", "persona", "memory-pack", "system-prompt", "tool", "app", "skill", "mcp", "built-in"] as const;

export type KindFilter = (typeof KIND_FILTERS)[number];

/** The pack's word for each kind, and for the whole list's filter. */
export const KIND_WORDS: Readonly<Record<KindFilter | "plugin", string>> = {
  plugin: "app_catalogue.label.kind_plugin",
  all: "app_catalogue.label.kind_all",
  persona: "app_catalogue.label.kind_persona",
  "memory-pack": "app_catalogue.label.kind_memory_pack",
  "system-prompt": "app_catalogue.label.kind_system_prompt",
  tool: "app_catalogue.label.kind_tool",
  app: "app_catalogue.label.kind_app",
  skill: "app_catalogue.label.kind_skill",
  mcp: "app_catalogue.label.kind_mcp",
  "built-in": "app_catalogue.label.built_in"
};

/** The pack's word for each category, `other` standing for none. */
export const CATEGORY_WORDS: Readonly<Record<CatalogueCategory | "other", string>> = {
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
export type PreviewedItem = Pick<CataloguePreview, "kind" | "name" | "title" | "description" | "readme" | "permissions" | "memories" | "extension" | "parts">;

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

/** The icon an item is shown by: its own mark where its manifest carries SVG text, else the icon it names, else the
 * one every item of its kind is marked by. */
export function itemIcon(app: { kind: PluginKind; extension: CatalogueExtension | null }): {
  name: string;
  svg: string | null;
} {
  return {
    name: app.extension?.iconName ?? KIND_ICONS[app.kind],
    svg: app.extension?.iconSvg ?? null
  };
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

/** The question an install and an update put, by the item's kind, and what each does. */
export const KIND_ASKS: Readonly<Record<PluginKind, { install: string; update: string; installEffect: string }>> = {
  plugin: { install: "app_catalogue.title.install_plugin", update: "app_catalogue.title.update_plugin", installEffect: "app_catalogue.message.install_plugin_effect" },
  app: { install: "app_catalogue.title.install", update: "app_catalogue.title.update", installEffect: "app_catalogue.message.install_effect" },
  skill: { install: "app_catalogue.title.install_skill", update: "app_catalogue.title.update_skill", installEffect: "app_catalogue.message.install_skill_effect" },
  mcp: { install: "app_catalogue.title.install_mcp", update: "app_catalogue.title.update_mcp", installEffect: "app_catalogue.message.install_mcp_effect" },
  persona: { install: "app_catalogue.title.install_persona", update: "app_catalogue.title.update_persona", installEffect: "app_catalogue.message.install_persona_effect" },
  "system-prompt": { install: "app_catalogue.title.install_prompt", update: "app_catalogue.title.update_prompt", installEffect: "app_catalogue.message.install_prompt_effect" },
  "memory-pack": { install: "app_catalogue.title.install_pack", update: "app_catalogue.title.update_pack", installEffect: "app_catalogue.message.install_pack_effect" }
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

/** The line under an item's name before its description: its kind's word and who stands behind it — the publisher its
 * manifest names, the platform's own built-in its service, else the person who made it. */
export function appLine(t: Translate, catalogue: Catalogue, app: CatalogueApp): string {
  const behind = app.extension?.publisher ?? (app.builtIn ? app.maker : personName(catalogue, app.maker));

  return [t(KIND_WORDS[app.kind]), behind].join(" · ");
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

/** What an item is filed under: the categories its manifest gives it, else its kind. The store's filter by kind reads
 * these, so a personal app that contributes tools is met under both. */
export function filed(app: CatalogueApp): string[] {
  const categories = app.extension?.categories ?? [];

  return categories.length > 0 ? categories : [app.kind];
}

/** The items a filter by scope, a filter by kind and a search leave, in the order of their titles as the reader's
 * locale reads them; the search matches the maker's text and the locale's alike. */
export function filteredApps(apps: readonly CatalogueApp[], filter: CatalogueFilter, query: string, kind: KindFilter = "all", locale = ""): CatalogueApp[] {
  const words = query.trim().toLowerCase();
  const titled = (app: CatalogueApp) => shownText(app, locale).title;

  return apps
    .filter((app) => filter === "all" || sharedWith(app, filter as ShareScope | "direct"))
    .filter((app) => kind === "all" || (kind === "built-in" ? app.builtIn : filed(app).includes(kind)))
    .filter((app) => {
      const shown = shownText(app, locale);

      return words === "" || [app.title, app.description, app.name, shown.title, shown.description].some((text) => text.toLowerCase().includes(words));
    })
    .toSorted((one, other) => titled(one).localeCompare(titled(other)));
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
