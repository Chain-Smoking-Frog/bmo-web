import { unitNumber } from "../../../../../utils/organization";
import { setOrgMemoryFixed } from "../../../../../utils/org-memory";

// One of a unit's memories allowed to be overwritten again (docs/web.md, 「System and organisation」, the org memory tab).
export default defineEventHandler(async (event): Promise<null> => {
  const signed = await signedInUser(event);

  await setOrgMemoryFixed(signed, unitNumber(getRouterParam(event, "unit")), unitNumber(getRouterParam(event, "memory")), false);

  return null;
});
