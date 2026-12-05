import type { Workspace } from "#shared/workspace";

// The item's workspace, for the TODO modal's progress tab (docs/web.md, 「An item's workspace」): its job branch in
// every repository, the diff, the dev server's address and the overlaps, read through the agency.
export default defineEventHandler(async (event): Promise<Workspace> => {
  await requireUserSession(event);

  return await agencyRoute<Workspace>("GET", `/items/${requireTodoId(event)}/workspace`, undefined, {}, event);
});
