import { wording } from "#shared/wording";

import { requireOwnSupervisor } from "../../../utils/agent-reach";

import type { SupervisorSettingsView } from "#shared/axes";

// One save of a supervisor's own settings — its reference switch, its persona and its generation settings — carried to
// the agency under the signed-in user, who the change is kept as made by (the agency's `docs/api.md`, 「supervisors」,
// a supervisor's settings). A field the save leaves out is left as it stands.
export default defineEventHandler(async (event): Promise<SupervisorSettingsView> => {
  const session = await signedInUser(event);
  const name = axisName(getRouterParam(event, "name"));

  await requireOwnSupervisor(event, name);

  const body = await readBody<Record<string, unknown>>(event);

  if (typeof body !== "object" || body === null) throw fail(400, wording("common.error.bad_action"));

  // Asked by its path: the published client names no live talk field (docs/boundary.md, 「Gaps the console meets」).
  const saved = await agencyRoute(
    "PATCH",
    `/supervisors/${encodeURIComponent(name)}/settings`,
    {
      by: session.name,
      ...(typeof body.referenceOn === "boolean" ? { referenceOn: body.referenceOn } : {}),
      ...(typeof body.persona === "string" || body.persona === null ? { persona: body.persona } : {}),
      ...(typeof body.generation === "object" && body.generation !== null ? { generation: body.generation } : {}),
      ...(typeof body.liveOn === "boolean" ? { liveOn: body.liveOn } : {}),
      ...(typeof body.liveModel === "string" || body.liveModel === null ? { liveModel: body.liveModel } : {}),
      ...(typeof body.liveRecentOn === "boolean" ? { liveRecentOn: body.liveRecentOn } : {})
    },
    {},
    event
  );

  return supervisorSettingsOf(saved);
});
