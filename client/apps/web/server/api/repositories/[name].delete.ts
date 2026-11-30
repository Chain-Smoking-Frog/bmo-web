// One repository removed, under the administrator's name alone and naming the confirmation its removal's read answered
// for it (docs/web.md, 「Access」; the agency's `docs/repositories.md`, 「Removing a repository」). A removal asked with
// no confirmation confirms nothing and is refused; a confirmation that no longer stands for this removal, a checkout a
// job holds, and a repository the administrator's account does not reach are each refused in the pack's words.
export default defineEventHandler(async (event): Promise<null> => {
  await requireAdministrator(event);

  await removeRepository(axisName(getRouterParam(event, "name")), removalConfirmation(event), event);

  return null;
});
