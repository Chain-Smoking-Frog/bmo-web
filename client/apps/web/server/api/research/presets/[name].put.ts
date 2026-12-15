import { wording } from "#shared/wording";

import { researchOwnerOf } from "../../../utils/research";
import { putResearchPreset, researchPresetNameOf, researchPresetPutOf } from "../../../utils/research-map";

import type { ResearchPreset } from "#shared/research";

// One node preset made, or replaced whole (docs/web.md, 「Research screen」). Whether it stands is the research unit's
// to say; a body not of a preset's shape goes no further.
export default defineEventHandler(async (event): Promise<ResearchPreset> => {
  const owner = await researchOwnerOf(event);

  const name = researchPresetNameOf(getRouterParam(event, "name"));
  const preset = researchPresetPutOf(await readBody<unknown>(event));

  if (name === null || preset === null) throw fail(400, wording("common.error.bad_action"));

  return await putResearchPreset(owner, name, preset);
});
