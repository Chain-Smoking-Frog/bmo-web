import { unitNumber } from "../../../../utils/organization";
import { addUnitRepository, repositoryAskOf } from "../../../../utils/organisation-agents";
import { orgAgentsFailure } from "../../../../utils/organisation-supply";

// A repository added under a unit, in the reader's name (docs/web.md, 「System and organisation」, the agents tab), as the
// body names it (`repositoryAskOf`).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireUserSession(event);

  const unit = unitNumber(getRouterParam(event, "unit"));
  const ask = await repositoryAskOf(event);

  try {
    await addUnitRepository(event, unit, ask);
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
