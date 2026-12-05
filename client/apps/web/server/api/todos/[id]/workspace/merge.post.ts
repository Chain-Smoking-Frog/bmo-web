import { wording } from "#shared/wording";

// The owner's merge from the item's workspace (docs/web.md, 「An item's workspace」): the pass of the item's job under
// review at its last stage, which hands the job its close, the close landing the branch on main. The job named must
// be one of the item's, read off the agency before the pass goes.
export default defineEventHandler(async (event): Promise<{ state: string }> => {
  await requireUserSession(event);

  const id = requireTodoId(event);
  const body = await readBody<{ jobId?: unknown }>(event);
  const jobId = body?.jobId;

  if (typeof jobId !== "number" || !Number.isSafeInteger(jobId) || jobId <= 0) throw fail(400, wording("todo.error.bad_action"));

  const job = await agencyRoute<{ itemId: number }>("GET", `/jobs/${jobId}`, undefined, {}, event);

  if (job.itemId !== id) throw fail(400, wording("todo.error.bad_action"));

  return await agencyRoute<{ state: string }>(
    "POST",
    `/jobs/${jobId}/owner-pass`,
    undefined,
    { codes: { "not-reviewing": "todo.error.merge_not_reviewing", "awaits-owner": "todo.error.merge_awaits_owner" } },
    event
  );
});
