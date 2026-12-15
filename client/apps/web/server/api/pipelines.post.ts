import { wording } from "#shared/wording";

import { pipelineBodyOf, PIPELINE_CALL, savedPipeline } from "../utils/pipelines";

import type { PipelineRecord } from "#shared/agency";

// A pipeline made under a name, as its first version. A definition the agency refuses comes back with the nodes and
// the wires its sentence names, so the screen marks them.
export default defineEventHandler(async (event): Promise<PipelineRecord> => {
  await requireUserSession(event);

  const body = await readBody<unknown>(event);
  const name = typeof (body as { name?: unknown } | null)?.name === "string" ? (body as { name: string }).name : null;
  const definition = pipelineBodyOf(body);

  if (name === null || definition === null) throw fail(400, wording("common.error.bad_action"));

  return await savedPipeline(name, definition, async () => await agencyCall(agency(event).POST("/pipelines", { body: { name, ...definition } }), PIPELINE_CALL));
});
