import { wording } from "#shared/wording";

import { PIPELINE_CALL } from "../../utils/pipelines";

import type { PipelineRecord } from "#shared/agency";

// One pipeline's definition, the latest version or the one `?version=` names.
export default defineEventHandler(async (event): Promise<PipelineRecord> => {
  await requireUserSession(event);

  const name = getRouterParam(event, "name", { decode: true }) ?? "";
  const asked = getQuery(event).version;
  const version = asked === undefined || asked === "" ? undefined : Number(asked);

  if (name === "" || (version !== undefined && (!Number.isSafeInteger(version) || version < 1))) throw fail(400, wording("common.error.bad_action"));

  return await agencyCall(agency(event).GET("/pipelines/{name}", { params: { path: { name }, query: version === undefined ? {} : { version } } }), PIPELINE_CALL);
});
