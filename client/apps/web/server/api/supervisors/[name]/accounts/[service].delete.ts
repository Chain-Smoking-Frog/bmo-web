import { requireOwnSupervisor } from "../../../../utils/agent-reach";
import { removeSupervisorAccount, serviceOf } from "../../../../utils/supervisor-accounts";

import type { SupervisorAccountsView } from "#shared/axes";

// A supervisor's account on one chat service removed; the rows answered as they then stand.
export default defineEventHandler(async (event): Promise<SupervisorAccountsView> => {
  const name = axisName(getRouterParam(event, "name"));

  await requireOwnSupervisor(event, name);

  return await removeSupervisorAccount(name, serviceOf(event), event);
});
