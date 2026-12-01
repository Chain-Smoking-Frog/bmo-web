import { orgAgentsFailure, removeDeclaration } from "../../../../utils/organisation-supply";

// The platform's declaration removed (docs/web.md, 「System and organisation」, the agents tab with the platform chosen), the administrator's; the agents given of it stay
// their people's.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireAdministrator(event);

  const unit = null;

  try {
    await removeDeclaration(event, unit, getRouterParam(event, "name") ?? "");
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
