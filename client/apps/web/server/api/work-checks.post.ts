import { BAD_WORK_CHECK, WORK_CHECK_CALL, workCheckContentOf, workCheckNameOf } from "../utils/work-checks";

import type { WorkCheck } from "#shared/agency";

// A check added under a name. The administrator's alone: its command runs on the platform's machine.
export default defineEventHandler(async (event): Promise<WorkCheck> => {
  await requireAdministrator(event);

  const body = await readBody<unknown>(event);
  const name = workCheckNameOf((body as { name?: unknown } | null)?.name);
  const content = workCheckContentOf(body);

  if (name === "" || content === null) return BAD_WORK_CHECK();

  return await agencyCall(agency(event).POST("/work-checks", { body: { name, ...content } }), WORK_CHECK_CALL);
});
