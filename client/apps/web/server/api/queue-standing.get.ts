import { readQueueStanding } from "../utils/queue-standing";

import type { QueueStandingView } from "#shared/types";

// Why each waiting item and each free agent does not start, as the agency's queue standing kept it at its last
// look (the agency's `docs/api.md`, 「queue」), for the board to say on the row and the agents' tab to mark on the
// seat (docs/web.md, the TODO panel and 「Agent management screen」). Only the code is read: the words a person
// sees are this console's pack's, held beside the code in `#shared/queue-standing`.
export default defineEventHandler(async (event): Promise<QueueStandingView> => {
  await requireUserSession(event);

  return await readQueueStanding();
});
