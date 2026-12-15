import { PIPELINE_CALL } from "../utils/pipelines";

import type { PipelineList } from "#shared/agency";

// The pipelines that stand and the name of the default one (the agency's `docs/api.md`, 「Pipelines」).
export default defineEventHandler(async (event): Promise<PipelineList> => {
  await requireUserSession(event);

  return await agencyCall(agency(event).GET("/pipelines"), PIPELINE_CALL);
});
