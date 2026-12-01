import { unitNumber } from "../../../../../utils/organization";
import { orgAgentsFailure, removeDeclaration } from "../../../../../utils/organisation-supply";

// A unit's declaration removed (docs/web.md, 「System and organisation」, the agents tab); the agents given of it stay
// their people's.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const unit = unitNumber(getRouterParam(event, "unit"));

  try {
    await removeDeclaration(event, unit, getRouterParam(event, "name") ?? "");
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
