import { serviceRequests } from "../../../utils/service-requests";

import type { ServiceRequest } from "#shared/service-requests";

// What every service asked of another's: the administrator's.
export default defineEventHandler(async (event): Promise<ServiceRequest[]> => {
  await requireAdministrator(event);

  return await serviceRequests();
});
