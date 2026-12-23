// One window of the platform's peak hours removed, for the administrator.
export default defineEventHandler(async (event): Promise<null> => {
  await requireAdministrator(event);

  await removePlatformPeakHours(axisName(getRouterParam(event, "id")));
  setResponseStatus(event, 204);

  return null;
});
