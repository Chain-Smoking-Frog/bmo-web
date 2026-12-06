import { sourceIdOf, USAGE_SOURCE_CALL } from "../../utils/usage-sources";

// One of the signed-in person's usage sources taken away; the secret it named stays where it was saved.
export default defineEventHandler(async (event): Promise<null> => {
  await requireUserSession(event);

  const sourceId = sourceIdOf(event);

  await agencyCall(agency(event).DELETE("/usage-sources/{sourceId}", { params: { path: { sourceId } } }), USAGE_SOURCE_CALL);
  setResponseStatus(event, 204);

  return null;
});
