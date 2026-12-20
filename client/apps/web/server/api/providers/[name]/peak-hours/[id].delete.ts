// One window of a provider's peak hours removed, for the administrator.
export default defineEventHandler(async (event): Promise<null> => {
  await requireAdministrator(event);

  await removePeakHours(axisName(getRouterParam(event, "name")), axisName(getRouterParam(event, "id")));
  setResponseStatus(event, 204);

  return null;
});
