import { itemRunsOf } from "../../../utils/job-runs";

import type { ItemRuns } from "#shared/types";

// What the jobs that carried an item say of it — how many ran it and for how long, each of them, the road its latest
// answered on, and the plan it laid out of its own — for the TODO modal's state tab and its job record (docs/web.md).
export default defineEventHandler(async (event): Promise<ItemRuns> => {
  await requireUserSession(event);

  return await itemRunsOf(requireTodoId(event));
});
