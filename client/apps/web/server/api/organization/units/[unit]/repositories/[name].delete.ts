import { wording } from "#shared/wording";

import { unitNumber } from "../../../../../utils/organization";
import { removeUnitRepository } from "../../../../../utils/organisation-agents";
import { orgAgentsFailure } from "../../../../../utils/organisation-supply";

// A repository of the unit's removed, under the administrator's name alone and naming the confirmation its removal's
// read answered (docs/web.md, 「System and organisation」, the agents tab; the agency's `docs/repositories.md`,
// 「Removing a repository」). The agency judges the row as any change of it, so a unit the account does not head is
// refused.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const unit = unitNumber(getRouterParam(event, "unit"));
  const name = getRouterParam(event, "name");

  if (name === undefined || name === "") throw fail(400, wording("organization.error.bad_request"));

  try {
    await removeUnitRepository(event, unit, decodeURIComponent(name), await requireAdministrator(event), removalConfirmation(event));
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
