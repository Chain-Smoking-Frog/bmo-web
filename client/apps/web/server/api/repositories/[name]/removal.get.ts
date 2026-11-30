import type { RepositoryRemovalView } from "#shared/axes";

// What removing this repository would take, read by the administrator alone (docs/web.md, 「Access」): the agency's
// removal's first call, which names no confirmation, takes nothing away and answers the repository with every checkout
// the removal would take, the confirmation its second call names and when that confirmation lapses (the agency's
// `docs/repositories.md`, 「Removing a repository」).
export default defineEventHandler(async (event): Promise<RepositoryRemovalView> => {
  await requireAdministrator(event);

  return await readRepositoryRemoval(axisName(getRouterParam(event, "name")), event);
});
