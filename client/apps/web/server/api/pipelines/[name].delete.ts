import { wording } from "#shared/wording";

import { PIPELINE_CALL } from "../../utils/pipelines";

// A pipeline taken away; the default one and one a job runs on are kept, and the agency says so.
export default defineEventHandler(async (event): Promise<null> => {
  await requireUserSession(event);

  const name = getRouterParam(event, "name", { decode: true }) ?? "";

  if (name === "") throw fail(400, wording("common.error.bad_action"));

  await agencyCall(agency(event).DELETE("/pipelines/{name}", { params: { path: { name } } }), PIPELINE_CALL);
  setResponseStatus(event, 204);

  return null;
});
