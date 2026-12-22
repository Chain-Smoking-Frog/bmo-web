import { wording } from "#shared/wording";

import { requireOwnSupervisor } from "../../../utils/agent-reach";

import type { SupervisorMemorySharesView } from "#shared/agency";

// One save of the whole list of a supervisor's partners, carried to the agency as the signed-in person, whose rights
// over each partner the agency judges (its `docs/api.md`, 「supervisors」).
export default defineEventHandler(async (event): Promise<SupervisorMemorySharesView> => {
  const session = await signedInUser(event);
  const name = axisName(getRouterParam(event, "name"));

  await requireOwnSupervisor(event, name);

  const body = await readBody<Record<string, unknown>>(event);
  const partners: unknown = body?.with;

  if (!Array.isArray(partners) || !partners.every((partner) => typeof partner === "string")) throw fail(400, wording("common.error.bad_action"));

  return await agencyRoute<SupervisorMemorySharesView>("PUT", `/supervisors/${encodeURIComponent(name)}/memory-shares`, { by: session.name, with: partners }, {}, event);
});
