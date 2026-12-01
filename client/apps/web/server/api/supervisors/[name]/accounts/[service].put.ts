import { wording } from "#shared/wording";

import { requireOwnSupervisor } from "../../../../utils/agent-reach";
import { accountFieldsOf, serviceOf, standSupervisorAccount } from "../../../../utils/supervisor-accounts";

import type { SupervisorAccountsView } from "#shared/axes";

// A supervisor's account on one chat service stood whole, its number and its secret's name both given; the rows
// answered as they then stand.
export default defineEventHandler(async (event): Promise<SupervisorAccountsView> => {
  const name = axisName(getRouterParam(event, "name"));

  await requireOwnSupervisor(event, name);

  const service = serviceOf(event);
  const fields = accountFieldsOf(await readBody<unknown>(event), true);

  if (fields === null || fields.number === undefined || fields.secret === undefined) throw fail(400, wording("common.error.bad_action"));

  return await standSupervisorAccount(name, service, { number: fields.number, secret: fields.secret }, event);
});
