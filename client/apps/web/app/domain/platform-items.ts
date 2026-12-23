import { appTitle } from "./apps";

import type { AppName } from "#shared/apps";
import type { PlatformItem, PlatformItemUser } from "#shared/platform-items";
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

/** The node's items as rows, each app's carrying its switch row. */
export function platformRows<S extends AppName>(items: readonly PlatformItem[], switches: readonly S[]): PlatformRow<S>[] {
  const byApp = new Map(switches.map((one) => [one.app, one]));

  return items.map((item) => ({ key: `${item.kind}:${item.source}:${item.name}`, item, switch: item.kind === "app" ? (byApp.get(item.name) ?? null) : null }));
}

/** The maker's texts of the items that a reader of a locale may want read in their language: each description, and each
 * title the item carries in no words of that locale. An app's title is its screen's own. */
export function itemOriginals(items: readonly PlatformItem[], locale: string): string[] {
  return items.flatMap((item) => [
    ...(item.kind !== "app" && item.title !== null && item.titles[locale] === undefined ? [item.title] : []),
    ...(item.description === null ? [] : [item.description])
  ]);
}

/** An item's name and description as a reader of a locale reads them: the locale's own title, else the reading that
 * came of the maker's, else the maker's; an item with no title stands under its name. */
export function itemTexts(item: PlatformItem, locale: string, readings: ReadonlyMap<string, string>): { title: string; description: string | null } {
  const read = (text: string): string => readings.get(text) ?? text;

  return {
    title: item.titles[locale] ?? (item.title === null ? item.name : item.kind === "app" ? item.title : read(item.title)),
    description: item.description === null ? null : read(item.description)
  };
}

/** The rows of a kind whose name or description holds the query, as filed or as read, in the order of their names. */
export function filteredRows<S extends AppName>(
  rows: readonly PlatformRow<S>[],
  view: { kind: KindFilter; query: string },
  locale: string,
  readings: ReadonlyMap<string, string>
): PlatformRow<S>[] {
  const words = view.query.trim().toLowerCase();
  const title = (row: PlatformRow<S>): string => itemTexts(row.item, locale, readings).title;
  const found = (item: PlatformItem): boolean => {
    const shown = itemTexts(item, locale, readings);

    return [item.name, item.title, ...Object.values(item.titles), item.description, shown.title, shown.description].some((text) => text?.toLowerCase().includes(words) === true);
  };

  return rows
    .filter((row) => (view.kind === "all" || row.item.kind === view.kind) && (words === "" || found(row.item)))
    .toSorted((one, other) => title(one).localeCompare(title(other), locale) || one.key.localeCompare(other.key));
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

/** Where an item is used, a line for each kind of user; one line saying so where nothing uses it. */
export function usedLines(t: Translate, item: PlatformItem): string[] {
  if (item.system) return [t("apps.label.system_only")];
  if (item.users.length === 0) return [t("apps.label.unused")];

  return (Object.keys(USER_WORDS) as PlatformItemUser["kind"][]).flatMap((kind) => {
    const names = item.users.filter((user) => user.kind === kind).map((user) => user.label ?? user.name);

    return names.length === 0 ? [] : [t(USER_WORDS[kind], { names: names.join(", ") })];
  });
}
