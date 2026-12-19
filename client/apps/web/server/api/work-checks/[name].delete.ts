import { BAD_WORK_CHECK, WORK_CHECK_CALL } from "../../utils/work-checks";

// A check taken away. One taken away is not given back when the agency is updated.
export default defineEventHandler(async (event): Promise<null> => {
  await requireAdministrator(event);

  const name = getRouterParam(event, "name", { decode: true }) ?? "";

  if (name === "") return BAD_WORK_CHECK();

  await agencyCall(agency(event).DELETE("/work-checks/{name}", { params: { path: { name } } }), WORK_CHECK_CALL);
  setResponseStatus(event, 204);

  return null;
});
