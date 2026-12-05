import { wording } from "#shared/wording";

import { signedInUser } from "../utils/accounts";

import type { QuestionPauseResult } from "#shared/types";

interface PauseBody {
  id?: unknown;
  paused?: unknown;
}

// Stopping a question's clock while he reads it, or starting it again. The row is bmo-job's to write, as the
// answer is: its fixed API moves a question between open and paused, and the time it settles by comes back with it.
// Whoever writes the live section does it, as the console's route scope judges (docs/web.md, 「Access」).
export default defineEventHandler(async (event): Promise<QuestionPauseResult> => {
  const reach = await questionReach(event, await signedInUser(event));

  const body = await readBody<PauseBody>(event);
  const id = body?.id;

  if (typeof id !== "number" || !Number.isInteger(id)) {
    throw fail(400, wording("question.error.bad_question_id"));
  }

  if (typeof body?.paused !== "boolean") {
    throw fail(400, wording("question.error.pause_direction"));
  }

  await ownersQuestion(id, reach);

  const question = await jobCall(job().PATCH("/questions/{questionId}", {
    params: { path: { questionId: id } },
    body: { state: body.paused ? "paused" : "open" }
  }));

  return {
    ok: true,
    pausedLeft: null,
    dueAt: question.dueAt === null ? null : Math.ceil(question.dueAt / 1000)
  };
});
