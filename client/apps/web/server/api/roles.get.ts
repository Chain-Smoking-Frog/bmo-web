import { countedHere } from "../utils/agent-list";
import { listedRole } from "../utils/agent-ownership";

import type { RolesView } from "#shared/axes";

// Every role, every bundle a role may give and every line a role may name (the agency's `docs/api.md`, 「roles」), each
// role with only its agents that are the reader's own or filed under a unit (docs/web.md, 「Access」), and its seats and
// counts those of the console's own place.
export default defineEventHandler(async (event): Promise<RolesView> => {
  const signed = await signedInUser(event);
  // A scoped read replaces the roles' agents with the node's own, the agency having judged them reached; the
  // console's whose-row filter answers the unscoped read as before.
  const scope = ownerParamsOf(getQuery(event));

  const [slots, waits] = await Promise.all([
    agencyCall(agency(event).GET("/slots")),
    agencyRoute<unknown>("GET", "/slot-requests?waiting=true", undefined, {}, event)
  ]);

  return await readRoles((role) => listedRole(role, signed.id), event, scope, (role) => countedHere(role, slots, waits));
});
