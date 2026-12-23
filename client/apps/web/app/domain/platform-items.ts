import { filterRecords } from "bmo-ui/shared/search";

import { appTitle } from "./apps";

import type { SearchField } from "bmo-ui/shared/search";
import type { AppName } from "#shared/apps";
import type { PlatformItem, PlatformItemUser, PlatformPart } from "#shared/platform-items";
import type { Translate } from "#shared/wording";

// The rows of the apps, tools and skills tab (docs/web.md, 「System and organisation」, the apps tab): the kinds the list is
// narrowed to, its search, and the texts a row and its details read as.

export const KIND_FILTERS = ["all", "app", "tool", "skill"] as const;

export type KindFilter = (typeof KIND_FILTERS)[number];

export const ITEM_KIND_WORDS: Readonly<Record<KindFilter, string>> = {
  all: "apps.label.kind_all",
  app: "apps.label.kind_app",
  tool: "apps.label.kind_tool",
  skill: "apps.label.kind_skill"
};

export const ITEM_KIND_ICONS: Readonly<Record<PlatformItem["kind"], string>> = {
  app: "i-material-symbols-widgets-outline",
  tool: "i-material-symbols-build-outline",
  skill: "i-material-symbols-menu-book-outline"
};

/** One row: an item, and for an app the node's switch of it. */
export interface PlatformRow<S extends AppName> {
  key: string;
  item: PlatformItem;
  switch: S | null;
}

export const PART_KIND_WORDS: Readonly<Record<PlatformPart["kind"], string>> = {
  app: ITEM_KIND_WORDS.app,
  tool: ITEM_KIND_WORDS.tool,
  skill: ITEM_KIND_WORDS.skill,
  mcp: "apps.label.part_mcp"
};

const keyOf = (item: PlatformItem): string => `${item.kind}:${item.source}:${item.name}`;

// An app the node switches that no read item names, as where the items were not read: its switch still stands.
function switchItem(app: AppName): PlatformItem {
  return {
    kind: "app",
    kinds: ["app"],
    name: app.app,
    title: app.title,
    titles: {},
    description: null,
    descriptions: {},
    app,
    source: "app",
    maker: null,
    plugin: null,
    holds: [],
    system: false,
    users: [],
    usedByRole: false,
    supervisors: null
  };
}

/** The node's items as rows, each app's carrying its switch row, and a row for every switch. */
export function platformRows<S extends AppName>(items: readonly PlatformItem[], switches: readonly S[]): PlatformRow<S>[] {
  const byApp = new Map(switches.map((one) => [one.app, one]));
  const read = new Set(items.filter((item) => item.kind === "app").map((item) => item.name));
  const all = [...items, ...switches.filter((one) => !read.has(one.app)).map(switchItem)];

  return all.map((item) => ({ key: keyOf(item), item, switch: item.kind === "app" ? (byApp.get(item.name) ?? null) : null }));
}

/** The items an app holds, in the order of their rows. */
export function heldBy<S extends AppName>(rows: readonly PlatformRow<S>[], app: string): PlatformRow<S>[] {
  return rows.filter((row) => row.item.kind !== "app" && row.item.app?.app === app);
}

/** A part's name as a reader of a locale reads it. */
export function partName(part: PlatformPart, locale: string): string {
  return part.titles[locale] ?? part.name;
}

/** What an app or a plugin holds that stands in no row of its own. */
export function unlistedParts<S extends AppName>(item: PlatformItem, held: readonly PlatformRow<S>[]): PlatformPart[] {
  return item.holds.filter((part) => !held.some((row) => row.item.kind === part.kind && row.item.name === part.name));
}

/** The page of a plugin in the marketplace, in its own company's catalogue where it is a shared one; none for what is no
 * plugin. */
export function pluginAddress(item: PlatformItem): { path: string; query: { company?: string } } | null {
  if (item.plugin === null) return null;

  const company = /^shared-(\d+)-/.exec(item.name)?.[1];

  return { path: `/marketplace/${encodeURIComponent(item.plugin)}`, query: company === undefined ? {} : { company } };
}

/** The maker's texts of the items that a reader of a locale may want read in their language: each description, and each
 * title the item carries in no words of that locale. An app's title is its screen's own. */
export function itemOriginals(items: readonly PlatformItem[], locale: string): string[] {
  return items.flatMap((item) => [
    ...(item.kind !== "app" && item.title !== null && item.titles[locale] === undefined ? [item.title] : []),
    ...(item.description === null || item.descriptions[locale] !== undefined ? [] : [item.description])
  ]);
}

/** An item's name and description as a reader of a locale reads them: the locale's own title, else the reading that
 * came of the maker's, else the maker's; an item with no title stands under its name. */
export function itemTexts(item: PlatformItem, locale: string, readings: ReadonlyMap<string, string>): { title: string; description: string | null } {
  const read = (text: string): string => readings.get(text) ?? text;

  return {
    title: item.titles[locale] ?? (item.title === null ? item.name : item.kind === "app" ? item.title : read(item.title)),
    description: item.descriptions[locale] ?? (item.description === null ? null : read(item.description))
  };
}

/** The description an item's details show: the locale's own where the item carries one, else the maker's, which alone
 * may be read in the reader's language. */
export function detailDescription(item: PlatformItem, locale: string): { text: string; own: boolean } | null {
  const own = item.descriptions[locale];

  if (own !== undefined) return { text: own, own: true };

  return item.description === null ? null : { text: item.description, own: false };
}

/** The line under a row's name: who made it, and the app it belongs to. */
export function metaLine(t: Translate, item: PlatformItem): string {
  const app = belongsTo(item);
  // An app nothing names a maker of says nothing of one on its row.
  const maker = item.kind === "app" && item.maker === null ? [] : [makerLine(t, item)];

  // An app made by the unit of its own name says it once.
  return [...new Set([...maker, ...(app === null ? [] : [app])])].join(" · ");
}

/** Every text of a row for the search: those it shows, `states` among them, then its name and the maker's own texts. */
export function rowFields<S extends AppName>(
  t: Translate,
  row: PlatformRow<S>,
  locale: string,
  readings: ReadonlyMap<string, string>,
  states: readonly string[] = []
): SearchField[] {
  const { item } = row;
  const shown = itemTexts(item, locale, readings);
  const field = (label: string, text: string | null, standing: boolean): SearchField => ({ label: t(label), text, shown: standing });

  return [
    field("common.label.name", shown.title, true),
    field("common.label.kind", item.kinds.map((kind) => t(ITEM_KIND_WORDS[kind])).join(" · "), true),
    field("apps.label.field_maker", metaLine(t, item), true),
    field("common.label.description", shown.description, true),
    ...states.map((state) => field("apps.label.field_state", state, true)),
    field("common.label.name", [item.name, item.title, ...Object.values(item.titles)].filter((one) => one !== null).join(" · "), false),
    field("common.label.description", [item.description, ...Object.values(item.descriptions)].filter((one) => one !== null).join(" · "), false),
    field("apps.label.field_contents", item.holds.flatMap((part) => [part.name, ...Object.values(part.titles)]).join(" · "), false),
    field("apps.label.field_used", usedLines(t, item).join(" · "), false)
  ];
}

/** The rows of a kind the query finds, in the order of their names. */
export function filteredRows<S extends AppName>(
  rows: readonly PlatformRow<S>[],
  view: { kind: KindFilter; query: string },
  fields: (row: PlatformRow<S>) => readonly SearchField[],
  title: (row: PlatformRow<S>) => string,
  locale: string | undefined
): PlatformRow<S>[] {
  const ofKind = rows.filter((row) => view.kind === "all" || row.item.kinds.includes(view.kind));

  return filterRecords(ofKind, fields, view.query, locale).toSorted((one, other) => title(one).localeCompare(title(other), locale) || one.key.localeCompare(other.key));
}

/** Who made an item: the reader, the service or publisher named, or what is known where none is. */
export function makerLine(t: Translate, item: PlatformItem): string {
  if (item.source === "own") return t("apps.label.source_own");
  if (item.maker !== null) return item.maker;

  return t(item.source === "installed" ? "apps.label.source_installed" : "apps.label.maker_unknown");
}

/** The app a tool or skill belongs to, by name; none for an app itself or one of no app. */
export function belongsTo(item: PlatformItem): string | null {
  return item.kind === "app" || item.app === null ? null : appTitle(item.app);
}

const USER_WORDS: Readonly<Record<PlatformItemUser["kind"], string>> = {
  role: "apps.label.used_by_roles",
  supervisor: "apps.label.used_by_supervisors",
  agent: "apps.label.used_by_agents"
};

const SUPERVISOR_WORDS: Readonly<Record<NonNullable<PlatformItem["supervisors"]>, string>> = {
  all: "apps.label.used_by_a_supervisor",
  administrator: "apps.label.used_by_admin_supervisors"
};

/** Where an item is used: a line for each kind of user, then what is known of those not named; one line saying so where
 * nothing uses it. */
export function usedLines(t: Translate, item: PlatformItem): string[] {
  if (item.system) return [t("apps.label.system_only")];

  const named = (Object.keys(USER_WORDS) as PlatformItemUser["kind"][]).flatMap((kind) => {
    const names = item.users.filter((user) => user.kind === kind).map((user) => user.label ?? user.name);

    return names.length === 0 ? [] : [t(USER_WORDS[kind], { names: names.join(", ") })];
  });
  const supervised = item.supervisors === null || item.users.some((user) => user.kind === "supervisor") ? [] : [t(SUPERVISOR_WORDS[item.supervisors])];
  const lines = [...named, ...(item.usedByRole ? [t("apps.label.used_by_a_role")] : []), ...supervised];

  return lines.length === 0 ? [t("apps.label.unused")] : lines;
}
