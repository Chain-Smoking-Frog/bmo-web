import { unitNumber } from "../../../../../../utils/organization";
import { declarationModels, orgAgentsFailure } from "../../../../../../utils/organisation-supply";

import type { OwnModel } from "#shared/own-agents";

// The models a road of a unit's declaration may name on one provider (docs/web.md, 「System and organisation」, the
// agents tab), for a reader who speaks for the unit.
export default defineEventHandler(async (event): Promise<OwnModel[]> => {
  const unit = unitNumber(getRouterParam(event, "unit"));

  try {
    return await declarationModels(event, unit, getRouterParam(event, "provider") ?? "");
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
