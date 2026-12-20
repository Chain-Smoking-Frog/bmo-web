import { agencyRoute } from "./agency";

import type { PeakRestView } from "#shared/peak-rest";
import type { SignedIn } from "./accounts";

interface WireAgent {
  name?: unknown;
  peakRestUntil?: unknown;
}

/** Which agents rest at peak hours now: every one for the administrator, who reads any account's agents on the people
 * tab, and a member's own alone. */
export async function readPeakRest(signed: SignedIn): Promise<PeakRestView> {
  if (!signed.administrator && signed.id === null) return { until: {} };

  const read = await agencyRoute<{ items?: WireAgent[] }>("GET", signed.administrator ? "/role-agents" : `/role-agents?ownerAccount=${signed.id}`);

  return {
    until: Object.fromEntries(
      (read.items ?? []).flatMap((agent) => (typeof agent.name === "string" && typeof agent.peakRestUntil === "number" ? [[agent.name, agent.peakRestUntil] as const] : []))
    )
  };
}
