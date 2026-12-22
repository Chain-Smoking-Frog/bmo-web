import { requireReadableAgent } from "../../../utils/agent-reach";

import type { SupervisorMemorySharesView } from "#shared/agency";

// The supervisors a supervisor shares its memories with (the agency's `docs/supervisors.md`, 「Sharing memories」), read
// for its settings dialog.
export default defineEventHandler(async (event): Promise<SupervisorMemorySharesView> => {
  await requireUserSession(event);

  const name = axisName(getRouterParam(event, "name"));

  await requireReadableAgent(event, name);

  return await agencyRoute<SupervisorMemorySharesView>("GET", `/supervisors/${encodeURIComponent(name)}/memory-shares`);
});
