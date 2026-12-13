import { patchDeclaration } from "../../../../utils/organisation-supply";

// The platform's declaration changed (docs/web.md, 「System and organisation」, the agents tab with the platform chosen), the
// administrator's, as a unit's is (`patchDeclaration`).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireAdministrator(event);

  return patchDeclaration(event, null);
});
