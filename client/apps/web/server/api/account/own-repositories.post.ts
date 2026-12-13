import { addOwnRepository, repositoryAskOf } from "../../utils/organisation-agents";
import { orgAgentsFailure } from "../../utils/organisation-supply";

// A repository added under the reader's own account, in the reader's name (docs/web.md, 「Settings」, the own repositories),
// as the body names it (`repositoryAskOf`).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await signedInUser(event);

  const ask = await repositoryAskOf(event);

  try {
    await addOwnRepository(event, ask);
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
