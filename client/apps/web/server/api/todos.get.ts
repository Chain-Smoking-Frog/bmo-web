import { conditionsOf } from "../../app/domain/todos";

import type { TodoBoard } from "#shared/types";

// The most numbers one ask carries, which is the most bmo-job answers in one page.
const IDS_LIMIT = 500;

// The TODO as it stands: the queue, what is waiting on the owner, and the finished ones as far back as the
// panel has asked for, narrowed by whatever conditions it carries, as bmo-job reads them. A search reaches
// every open item, not the page in hand. Asked as `?ids=1,2,3`, the board holds those items alone, a project's among
// them.
export default defineEventHandler(async (event): Promise<TodoBoard> => {
  await requireUserSession(event);

  const query = getQuery(event);

  return readTodoBoard({
    limit: doneLimit(query.done),
    query: searchedFor(query.q),
    conditions: conditionsOf(query),
    account: todoAccountOf(event),
    ids: query.ids === undefined ? null : idsOf(query.ids, IDS_LIMIT)
  });
});
