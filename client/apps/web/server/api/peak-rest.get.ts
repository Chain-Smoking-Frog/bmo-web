import type { PeakRestView } from "#shared/peak-rest";

// The agents resting for their providers' peak hours, each with when it is free (docs/web.md, 「What each agent is doing
// now」).
export default defineEventHandler(async (event): Promise<PeakRestView> => {
  await requireUserSession(event);

  return await readPeakRest(await signedInUser(event));
});
