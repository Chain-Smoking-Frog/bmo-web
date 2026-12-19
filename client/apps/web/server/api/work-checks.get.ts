import { WORK_CHECK_CALL } from "../utils/work-checks";

import type { WorkCheckList } from "#shared/agency";

// The checks run when a coder says the work is done (the pipeline's `docs/api.md`, 「Work checks」); the
// administrator's alone, as only the administrator writes them.
export default defineEventHandler(async (event): Promise<WorkCheckList> => {
  await requireAdministrator(event);

  return await agencyCall(agency(event).GET("/work-checks"), WORK_CHECK_CALL);
});
