import { unitNumber } from "../../../../../utils/organization";
import { patchDeclaration } from "../../../../../utils/organisation-supply";

// A unit's declaration changed (docs/web.md, 「System and organisation」, the agents tab), as the body names it
// (`patchDeclaration`).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireUserSession(event);

  return patchDeclaration(event, unitNumber(getRouterParam(event, "unit")));
});
