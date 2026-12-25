import { ORGANIZATION_KEY, ORGANIZATION_TABS, PERSON_NODE, UNIT_KEY, organizationAddress, organizationTabNamed } from "./organization";
import { PLATFORM_NODE } from "#shared/paths";

import type { LinkNode, OrganizationTab } from "./organization";

const VIEW_KEY = "bmo-web.organization-view";

// The node and the tab the platform screen was last left on in this browser, kept the way every other choice on this
// console is kept: a node is the reader's own, the platform, or a company or unit by its number, and the unit rides
// beside its company only where the node is a company.
export interface OrganizationView {
  node: LinkNode | number;
  unit: number | null;
  tab: string;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function organizationViewOf(held: unknown, tabs: readonly OrganizationTab[] = ORGANIZATION_TABS): OrganizationView | null {
  if (typeof held !== "object" || held === null) return null;

  const { node, unit, tab } = held as { node?: unknown; unit?: unknown; tab?: unknown };

  if (node !== PERSON_NODE && node !== PLATFORM_NODE && !isPositiveInteger(node)) return null;
  if (typeof tab !== "string" || organizationTabNamed(tab, tabs) === null) return null;

  return { node, unit: typeof node === "number" && isPositiveInteger(unit) ? unit : null, tab };
}

export function keptOrganizationAddress(view: OrganizationView) {
  return organizationAddress(view.tab, {
    [ORGANIZATION_KEY]: String(view.node),
    ...(view.unit === null ? {} : { [UNIT_KEY]: String(view.unit) })
  });
}

export function readOrganizationView(tabs: readonly OrganizationTab[] = ORGANIZATION_TABS): OrganizationView | null {
  try {
    const raw = window.localStorage.getItem(VIEW_KEY);

    return raw === null ? null : organizationViewOf(JSON.parse(raw), tabs);
  } catch {
    return null;
  }
}

export function keepOrganizationView(view: OrganizationView): void {
  if (!import.meta.client) return;

  try {
    window.localStorage.setItem(VIEW_KEY, JSON.stringify(view));
  } catch {
    // A browser that refuses storage still opens the screen on the node it names.
  }
}
