import { wording } from "#shared/wording";

import { researchOwnerOf } from "../../../utils/research";
import { readResearchPreset, researchPresetNameOf } from "../../../utils/research-map";

import type { ResearchPreset } from "#shared/research";

// One node preset (docs/web.md, 「Research screen」).
export default defineEventHandler(async (event): Promise<ResearchPreset> => {
  const owner = await researchOwnerOf(event);

  const name = researchPresetNameOf(getRouterParam(event, "name"));

  if (name === null) throw fail(400, wording("common.error.bad_action"));

  return await readResearchPreset(owner, name);
});
