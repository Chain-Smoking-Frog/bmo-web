import { wording } from "#shared/wording";

import { unitNumber } from "../../../../../../utils/organization";
import { readUnitRepositoryRemoval } from "../../../../../../utils/organisation-agents";
import { orgAgentsFailure } from "../../../../../../utils/organisation-supply";

import type { RepositoryRemovalView } from "#shared/axes";

// What removing one of the unit's repositories would take, read by the administrator alone: the removal's first call,
// which takes nothing away and answers the checkouts the removal would take with the confirmation its second call names
// (docs/web.md, 「System and organisation」, the agents tab; the agency's `docs/repositories.md`, 「Removing a
// repository」).
export default defineEventHandler(async (event): Promise<RepositoryRemovalView> => {
  const unit = unitNumber(getRouterParam(event, "unit"));
  const name = getRouterParam(event, "name");

  if (name === undefined || name === "") throw fail(400, wording("organization.error.bad_request"));

  try {
    return await readUnitRepositoryRemoval(event, unit, decodeURIComponent(name), await requireAdministrator(event));
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
