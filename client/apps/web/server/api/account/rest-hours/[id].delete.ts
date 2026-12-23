import { removeOwnRestWindow } from "../../../utils/rest-hours";

// One of the reader's own windows removed.
export default defineEventHandler(async (event): Promise<null> => {
  await removeOwnRestWindow(await signedInUser(event), axisName(getRouterParam(event, "id")));
  setResponseStatus(event, 204);

  return null;
});
