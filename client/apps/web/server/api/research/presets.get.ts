import { researchOwnerOf } from "../../utils/research";
import { readResearchPresets } from "../../utils/research-map";

import type { ResearchPreset } from "#shared/research";

// The node presets a research's mind map starts from (docs/web.md, 「Research screen」).
export default defineEventHandler(async (event): Promise<ResearchPreset[]> => {
  const owner = await researchOwnerOf(event);

  return await readResearchPresets(owner);
});
