import { readProviderModels, supervisorsOwnedBy } from "./axes";

import type { H3Event } from "h3";

/** When a person's own BMO is carried onto a provider: on their choice, or only where its own road takes no send now. */
export type OwnCarry = "chosen" | "where-closed";

/**
 * The reader's own BMO, their first own supervisor, put onto a provider they supply, where it stands on another (docs/web.md,
 * 「The start guide」 and 「Settings」, the supply section): the provider's first model, at medium effort with no
 * advisor, a provider that takes no medium effort keeping its own. The start guide carries it on the reader's choice;
 * a source the settings gain carries it only where the agency answers that its own road takes no send now
 * (`GET /supervisors/{supervisorName}/road`), so a road that answers stays the reader's. Each call is made in the
 * reader's name, on their own supervisor alone.
 */
export async function carryOwnOnto(event: H3Event, account: number, provider: string, when: OwnCarry): Promise<void> {
  const own = (await supervisorsOwnedBy(account))[0];

  if (own === undefined) return;

  const path = { params: { path: { supervisorName: own.name } } };
  const held = await agencyCall(agency(event).GET("/supervisors/{supervisorName}", path));

  if (held.provider === provider) return;

  if (when === "where-closed") {
    const road = await agencyRoute<{ answers?: unknown }>("GET", `/supervisors/${encodeURIComponent(own.name)}/road`, undefined, {}, event);

    if (road.answers !== false) return;
  }

  const first = (await readProviderModels(provider)).models[0];

  if (first === undefined) return;

  // Medium effort is named only where the model's catalogue entry lists it; a model that lists no medium keeps its
  // own effort, and a change the agency refuses fails here.
  const road = { provider, model: first.id, advisor: null };
  const effort = first.efforts.includes(MEDIUM_EFFORT) ? { effort: MEDIUM_EFFORT } : {};

  await agencyCall(agency(event).PATCH("/supervisors/{supervisorName}", { ...path, body: { ...road, ...effort } }));
}

const MEDIUM_EFFORT = "medium";
