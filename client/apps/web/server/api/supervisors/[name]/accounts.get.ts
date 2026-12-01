import { requireOwnSupervisor } from "../../../utils/agent-reach";
import { supervisorAccountsOf } from "../../../utils/supervisor-accounts";

import type { SupervisorAccountsView } from "#shared/axes";

// A supervisor's bot accounts, one row to each chat service (docs/web.md, the supervisor's bot accounts), for a reader who
// may change the supervisor.
export default defineEventHandler(async (event): Promise<SupervisorAccountsView> => {
  const name = axisName(getRouterParam(event, "name"));

  await requireOwnSupervisor(event, name);

  return await supervisorAccountsOf(name, event);
});
