import { wording } from "#shared/wording";

import { pipelineBodyOf, PIPELINE_CALL, savedPipeline } from "../../utils/pipelines";

import type { PipelineRecord } from "#shared/agency";

// A pipeline's next version. A definition the agency refuses comes back with the nodes and the wires its sentence
// names, so the screen marks them.
export default defineEventHandler(async (event): Promise<PipelineRecord> => {
  await requireUserSession(event);

  const name = getRouterParam(event, "name", { decode: true }) ?? "";
  const definition = pipelineBodyOf(await readBody<unknown>(event));

  if (name === "" || definition === null) throw fail(400, wording("common.error.bad_action"));

  return await savedPipeline(name, definition, async () => await agencyCall(agency(event).PUT("/pipelines/{name}", { params: { path: { name } }, body: definition }), PIPELINE_CALL));
});
