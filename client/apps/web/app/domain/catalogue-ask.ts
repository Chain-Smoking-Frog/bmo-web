// The question before a plugin is installed or updated, opened by the plugin's page and by the installs from outside
// (docs/web.md, 「App catalogue」).

import { CatalogueAskDialog } from "#components";
import { useOverlay } from "#imports";

import type { PermissionReach } from "#shared/app-permissions";
import type { CatalogueApp, CatalogueLeftOut, CatalogueLesson, CataloguePart } from "#shared/app-catalogue";

export interface CatalogueAsked {
  item: string;
  update: boolean;
  parts: CataloguePart[];
  before: CataloguePart[] | null;
  leftOut: CatalogueLeftOut[];
  reach: PermissionReach;
  language: string | null;
  memories: CatalogueLesson[];
  grown?: boolean;
  builtIn?: CatalogueApp["builtIn"];
  // Nothing was read of how a server connects, as of an item not yet kept.
  unread?: boolean;
  // The pack's sentence for what this install does, where it is not the catalogue's own.
  effect?: string;
}

export function useCatalogueAsk(): (asked: CatalogueAsked) => Promise<boolean> {
  const overlay = useOverlay();

  return async (props) => (await overlay.create(CatalogueAskDialog, { props, destroyOnClose: true }).open()) === true;
}
