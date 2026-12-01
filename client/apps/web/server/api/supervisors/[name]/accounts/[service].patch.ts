import { wording } from "#shared/wording";

import { requireOwnSupervisor } from "../../../../utils/agent-reach";
import { accountFieldsOf, changeSupervisorAccount, serviceOf } from "../../../../utils/supervisor-accounts";

import type { SupervisorAccountsView } from "#shared/axes";

// A supervisor's account on one chat service changed by the fields the request names; the rows answered as they
// then stand.
export default defineEventHandler(async (event): Promise<SupervisorAccountsView> => {
  const name = axisName(getRouterParam(event, "name"));

  await requireOwnSupervisor(event, name);

  const service = serviceOf(event);
  const change = accountFieldsOf(await readBody<unknown>(event), false);

  if (change === null) throw fail(400, wording("common.error.bad_action"));

  return await changeSupervisorAccount(name, service, change, event);
});
