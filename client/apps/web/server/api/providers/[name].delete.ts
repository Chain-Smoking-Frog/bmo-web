// A custom provider removed, for the administrator; the agency refuses a built-in one, and one whose removal would
// leave a model something names with no address (the agency's `docs/providers.md`, 「A custom provider's addresses on
// its models」).
export default defineEventHandler(async (event): Promise<null> => {
  await requireAdministrator(event);

  await removeProvider(axisName(getRouterParam(event, "name")));
  setResponseStatus(event, 204);

  return null;
});
