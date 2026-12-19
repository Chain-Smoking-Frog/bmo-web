import { wording } from "#shared/wording";

import { WORK_CHECK_CALL, workCheckContentOf } from "../utils/work-checks";

import type { WorkCheck } from "#shared/agency";

// A check added under a name. The administrator's alone: its command runs on the platform's machine.
export default defineEventHandler(async (event): Promise<WorkCheck> => {
  await requireAdministrator(event);

  const body = await readBody<unknown>(event);
  const given = (body as { name?: unknown } | null)?.name;
  const name = typeof given === "string" ? given : "";
  const content = workCheckContentOf(body);

  if (name === "" || content === null) throw fail(400, wording("common.error.bad_action"));

  return await agencyCall(agency(event).POST("/work-checks", { body: { name, ...content } }), WORK_CHECK_CALL);
});
