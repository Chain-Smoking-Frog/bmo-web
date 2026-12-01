import { declarationModels, orgAgentsFailure } from "../../../../../utils/organisation-supply";

import type { OwnModel } from "#shared/own-agents";

// The models a road of the platform's declaration may name on one provider (docs/web.md, 「System and organisation」,
// the agents tab with the platform chosen), the administrator's.
export default defineEventHandler(async (event): Promise<OwnModel[]> => {
  await requireAdministrator(event);

  const unit = null;

  try {
    return await declarationModels(event, unit, getRouterParam(event, "provider") ?? "");
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
