import { pipelineChoices } from "../utils/pipelines";

import type { PipelineChoices } from "#shared/agency";

// What a node may be given as its role and as its agent: the agency's roles and agents, each by its key and the
// name it is shown by.
export default defineEventHandler(async (event): Promise<PipelineChoices> => {
  await requireUserSession(event);

  return await pipelineChoices(event);
});
