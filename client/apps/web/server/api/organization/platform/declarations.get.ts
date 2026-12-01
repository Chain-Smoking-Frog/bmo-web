import { orgAgentsFailure, linkDeclarations } from "../../../utils/organisation-supply";

import type { DeclarationsView } from "#shared/organisation-supply";

// The platform's declarations (docs/web.md, 「System and organisation」, the agents tab with the platform chosen), the administrator's: the agents it declares for its
// people, the roles one may be made of, and whether the reader speaks for the unit.
export default defineEventHandler(async (event): Promise<DeclarationsView> => {
  await requireAdministrator(event);

  const unit = null;

  try {
    return await linkDeclarations(event, unit);
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
