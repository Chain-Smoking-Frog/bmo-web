import { putDecision } from "../../../utils/service-requests";

import type { ServiceRequestDecision } from "#shared/service-requests";

// The administrator allows a service's request, or takes it back.
export default defineEventHandler(async (event): Promise<void> => {
  const signed = await requireAdministrator(event);
  const { service, relation, object, allowed } = (await readBody(event)) as Partial<ServiceRequestDecision>;

  if (typeof service !== "string" || typeof relation !== "string" || typeof object !== "string" || typeof allowed !== "boolean") {
    throw createError({ statusCode: 400, statusMessage: "Bad Request" });
  }

  await putDecision(signed, { service, relation, object, allowed });
});
