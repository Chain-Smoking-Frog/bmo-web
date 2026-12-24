import { wording } from "#shared/wording";

import { signedInUser } from "../../utils/accounts";

import type { QuestionReading } from "#shared/types";

// One question by its number, for the questions window opened on one the waiting list does not hold (docs/web.md, 「The
// questions window」).
export default defineEventHandler(async (event): Promise<QuestionReading> => {
  const reach = await questionReach(event, await signedInUser(event));
  const id = Number(getRouterParam(event, "id"));

  if (!Number.isSafeInteger(id) || id <= 0) throw fail(400, wording("question.error.bad_question_id"));

  return await questionReading(id, reach);
});
