import { wording } from "#shared/wording";

// The checks a reader saw marked done at once (docs/web.md, 「The side panel」): of the items named, those whose check
// waits for them now, so a member reaches their own alone and a check nobody named stands.
export default defineEventHandler(async (event): Promise<{ cleared: number }> => {
  await requireUserSession(event);

  const ids: unknown = (await readBody<{ ids?: unknown } | undefined>(event))?.ids;

  if (!Array.isArray(ids) || !ids.every((id) => Number.isInteger(id))) throw fail(400, wording("todo.error.bad_item_id"));

  const waiting = await readOwnerChecks(todoAccountOf(event));

  return { cleared: await clearOwnerChecks(waiting.map((check) => check.id).filter((id) => ids.includes(id))) };
});
