import { wording } from "#shared/wording";

import { WORK_CHECK_CALL, workCheckContentOf } from "../../utils/work-checks";

import type { WorkCheck } from "#shared/agency";

// A check's content written over the whole of it; its name stays.
export default defineEventHandler(async (event): Promise<WorkCheck> => {
  await requireAdministrator(event);

  const name = getRouterParam(event, "name", { decode: true }) ?? "";
  const content = workCheckContentOf(await readBody<unknown>(event));

  if (name === "" || content === null) throw fail(400, wording("common.error.bad_action"));

  return await agencyCall(agency(event).PUT("/work-checks/{name}", { params: { path: { name } }, body: content }), WORK_CHECK_CALL);
});
