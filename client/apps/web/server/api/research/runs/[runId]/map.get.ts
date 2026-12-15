import { wording } from "#shared/wording";

import { researchIdOf, researchOwnerOf } from "../../../../utils/research";
import { readResearchRunMap } from "../../../../utils/research-map";

import type { ResearchRunMap } from "#shared/research";

// A research run's mind map as its result holds it now (docs/web.md, 「Research screen」).
export default defineEventHandler(async (event): Promise<ResearchRunMap> => {
  const owner = await researchOwnerOf(event);

  const runId = researchIdOf(getRouterParam(event, "runId"));

  if (runId === null) throw fail(400, wording("common.error.bad_action"));

  return await readResearchRunMap(owner, runId);
});
