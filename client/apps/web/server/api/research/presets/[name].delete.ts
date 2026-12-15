import { wording } from "#shared/wording";

import { researchOwnerOf } from "../../../utils/research";
import { removeResearchPreset, researchPresetNameOf } from "../../../utils/research-map";

// One node preset taken away; the unit refuses the default and one a category still names (docs/web.md, 「Research
// screen」).
export default defineEventHandler(async (event): Promise<null> => {
  const owner = await researchOwnerOf(event);

  const name = researchPresetNameOf(getRouterParam(event, "name"));

  if (name === null) throw fail(400, wording("common.error.bad_action"));

  await removeResearchPreset(owner, name);

  return null;
});
