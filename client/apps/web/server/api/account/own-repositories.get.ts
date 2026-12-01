import { ownRepositories } from "../../utils/organisation-agents";
import { orgAgentsFailure } from "../../utils/organisation-supply";

import type { OwnRepositories } from "#shared/organisation-agents";

// The repositories of the reader's own account, and whether they may add one (docs/web.md, 「Settings」, the own repositories).
export default defineEventHandler(async (event): Promise<OwnRepositories> => {
  try {
    return await ownRepositories(await signedInUser(event));
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
