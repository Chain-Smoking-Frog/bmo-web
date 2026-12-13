import { readStageStatistics } from "../utils/stage-statistics";

import type { StageStatistics } from "#shared/types";

// How long the jobs' stages took, by kind, role and model (docs/web.md, 「Stage time statistics」). Like the job
// routes it is opened to nobody but the administrator, and the agency is asked as the person signed in.
export default defineEventHandler(async (event): Promise<StageStatistics> => {
  await requireUserSession(event);

  return await readStageStatistics(event);
});
