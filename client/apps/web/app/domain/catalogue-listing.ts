// What the share and listing dialog of the marketplace sends (docs/web.md, 「App catalogue」): only what the publisher
// changed, since a listing item once sent no longer follows the plugin's manifest.

import { sharedWith } from "#shared/app-catalogue";

import type { Catalogue, CatalogueApp, CatalogueCategory, CatalogueLinks, CatalogueListingEdit, CatalogueTarget, ShareScope } from "#shared/app-catalogue";

export const LINK_KEYS: readonly (keyof CatalogueLinks)[] = ["documentation", "support", "website", "privacy"];

/** The most bytes a listing's SVG icon holds. */
export const ICON_SVG_MOST = 64 * 1024;

/** A listing as the dialog's fields hold it, in one language. */
export interface ListingForm {
  title: string;
  description: string;
  details: string;
  category: CatalogueCategory | "other";
  // The SVG's text, empty for none; an icon the screen draws by name stays unless an SVG replaces or removes it.
  svg: string;
  iconName: string | null;
  links: Record<keyof CatalogueLinks, string>;
}

/** The fields a plugin's listing opens with, in the language its texts are edited in; blank for a new one. */
export function listingForm(app: CatalogueApp | null, language: string): ListingForm {
  const listing = app?.listing;

  return {
    title: app === null ? "" : (app.titles[language] ?? app.title),
    description: app === null ? "" : (app.descriptions[language] ?? app.description),
    details: listing?.details[language] ?? "",
    category: listing?.category ?? "other",
    svg: listing?.icon?.svg ?? "",
    iconName: listing?.icon?.name ?? null,
    links: Object.fromEntries(LINK_KEYS.map((key) => [key, listing?.links[key] ?? ""])) as Record<keyof CatalogueLinks, string>
  };
}

/** The links a form holds that are not `https` addresses. */
export function badLinks(form: ListingForm): (keyof CatalogueLinks)[] {
  return LINK_KEYS.filter((key) => {
    const url = form.links[key].trim();

    return url !== "" && URL.parse(url)?.protocol !== "https:";
  });
}

/** What changed from what the form opened with, or null where nothing did. A title or a description emptied is left
 * as it stands, details emptied are taken away, and the links go whole. */
export function listingEdit(opened: ListingForm, form: ListingForm, language: string): CatalogueListingEdit | null {
  const edit: CatalogueListingEdit = {};
  const title = form.title.trim();
  const description = form.description.trim();

  if (title !== "" && title !== opened.title) edit.title = title;
  if (description !== "" && description !== opened.description) edit.description = description;
  if (form.details.trim() !== opened.details.trim()) edit.details = form.details.trim() === "" ? null : form.details;
  if (form.category !== opened.category) edit.category = form.category === "other" ? null : form.category;

  if (form.svg !== opened.svg || form.iconName !== opened.iconName) {
    edit.icon = form.svg !== "" ? { svg: form.svg } : form.iconName !== null ? { name: form.iconName } : null;
  }

  if (LINK_KEYS.some((key) => form.links[key].trim() !== opened.links[key])) {
    edit.links = Object.fromEntries(LINK_KEYS.flatMap((key) => (form.links[key].trim() === "" ? [] : [[key, form.links[key].trim()]])));
  }

  return Object.keys(edit).length === 0 ? null : { language, ...edit };
}

/** The targets a share sends: the scopes ticked that the organisation still allows, and every person, group and unit
 * the plugin is already shared with, which the dialog does not show. */
export function shareTargets(ticked: readonly ShareScope[], ceiling: readonly ShareScope[], held: readonly CatalogueTarget[]): CatalogueTarget[] {
  const named = held.filter((target) => !("team" in target || "heads" in target || "company" in target));

  return [...ticked.filter((scope) => ceiling.includes(scope)).map((scope) => ({ [scope]: true }) as CatalogueTarget), ...named];
}

/** The scopes a new version's form opens with: what the plugin is shared with, else the team and the heads. */
export function openedScopes(app: CatalogueApp | null, ceiling: readonly ShareScope[]): ShareScope[] {
  return ceiling.filter((scope) => (app === null ? scope === "team" || scope === "heads" : sharedWith(app, scope)));
}

/** The reader's own plugin of a name, which sharing under that name adds a version to. */
export function ownPlugin(catalogue: Pick<Catalogue, "apps" | "me">, name: string): CatalogueApp | null {
  return catalogue.apps.find((app) => app.id === `${catalogue.me}-${name}`) ?? null;
}

/** Whether the reader may share a new version of a plugin: their own, shared from their own items. One whose sharing
 * ended is shared again by it. */
export function mayShareAnew(catalogue: Pick<Catalogue, "me">, app: CatalogueApp): boolean {
  return app.id === `${catalogue.me}-${app.name}` && !app.builtIn && app.origin === null && app.registryOrigin === null;
}
