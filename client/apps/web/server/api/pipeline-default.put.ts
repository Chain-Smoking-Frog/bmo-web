import { wording } from "#shared/wording";

import { PIPELINE_CALL } from "../utils/pipelines";

// The pipeline a job runs where its item names none.
export default defineEventHandler(async (event): Promise<{ name: string }> => {
  await requireUserSession(event);

  const name = (await readBody<{ name?: unknown } | null>(event))?.name;

  if (typeof name !== "string" || name === "") throw fail(400, wording("common.error.bad_action"));

  return await agencyCall(agency(event).PUT("/pipeline-default", { body: { name } }), PIPELINE_CALL);
});
