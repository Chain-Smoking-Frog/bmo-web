import { unitNumber } from "../../../../utils/organization";
import { orgAgentsFailure, linkDeclarations } from "../../../../utils/organisation-supply";

import type { DeclarationsView } from "#shared/organisation-supply";

// A unit's declarations (docs/web.md, 「System and organisation」, the agents tab): the agents it declares for its
// people, the roles one may be made of, and whether the reader speaks for the unit.
export default defineEventHandler(async (event): Promise<DeclarationsView> => {
  const unit = unitNumber(getRouterParam(event, "unit"));

  try {
    return await linkDeclarations(event, unit);
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
