import { wording } from "#shared/wording";

import { readResearchRun, researchIdOf, researchOwnerOf } from "../../../utils/research";

import type { ResearchRunDetail } from "#shared/research";

// An item's research run with its log, oldest first (docs/web.md, 「Research screen」).
export default defineEventHandler(async (event): Promise<ResearchRunDetail> => {
  const owner = await researchOwnerOf(event);

  const runId = researchIdOf(getRouterParam(event, "runId"));

  if (runId === null) throw fail(400, wording("common.error.bad_action"));

  return await readResearchRun(owner, runId);
});
