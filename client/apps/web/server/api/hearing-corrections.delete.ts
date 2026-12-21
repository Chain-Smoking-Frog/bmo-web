import { dropHearingCorrection, heardOf, hearingCorrections } from "../utils/voice";

import type { HearingCorrection } from "#shared/types";

// The words the transcriber mishears and what was said instead, as the voice engine keeps them (its
// `docs/boundary-api.md`, `/hearing-corrections`): one deleted, named by the query's `heard`; answers the ones left.
export default defineEventHandler(async (event): Promise<HearingCorrection[]> => {
  await requireAdministrator(event);
  await dropHearingCorrection(heardOf(getQuery(event).heard));

  return await hearingCorrections();
});
