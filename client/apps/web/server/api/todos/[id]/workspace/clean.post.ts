import type { WorkspaceCleaned } from "#shared/workspace";

// The item's workspace cleaned once no job of it is at work: its dev server taken down, its lent checkout cleared
// and taken away and its landed branches deleted (docs/web.md, 「An item's workspace」).
export default defineEventHandler(async (event): Promise<WorkspaceCleaned> => {
  await requireUserSession(event);

  return await agencyRoute<WorkspaceCleaned>("POST", `/items/${requireTodoId(event)}/workspace/clean`, undefined, { codes: { "job-at-work": "todo.error.workspace_at_work" } }, event);
});
