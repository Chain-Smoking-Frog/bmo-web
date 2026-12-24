import { bundleUses } from "../../shared/bundle-uses";
import { CONSOLE_NAMESPACE } from "./console-key";
import { OWNER_KEY_HEADER, OWNER_ROLE_HEADER } from "./owner-key";
import { unitHeaders } from "./units";

import type { BundleUses } from "../../shared/bundle-uses";
import type { UnitAddress } from "./units";
import type { ConsoleManifest } from "bmo-ui/shared/console-manifest";

// A unit's bundle read by the console itself, to hold what it imports to what a console offers (docs/web.md,
// 「Screens a unit brings」).

/** What a bundle imports of the shared libraries, its files asked of the unit through `read` as a reader of the
 * manifest's role asks them, the console standing for the reader where the manifest wants a key. */
export async function bundleUsesOf(
  unit: UnitAddress,
  manifest: ConsoleManifest,
  read: (address: string, headers: Record<string, string>) => Promise<string>
): Promise<BundleUses> {
  const headers = {
    ...unitHeaders(unit),
    [OWNER_ROLE_HEADER]: manifest.role,
    ...(manifest.ownerKey ? { [OWNER_KEY_HEADER]: `service:${CONSOLE_NAMESPACE}` } : {})
  };

  return await bundleUses(`${unit.address}${manifest.bundle}`, (address) => read(address, headers));
}
