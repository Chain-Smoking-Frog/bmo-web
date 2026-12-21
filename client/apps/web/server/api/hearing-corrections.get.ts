import { hearingCorrections } from "../utils/voice";

import type { HearingCorrection } from "#shared/types";

// The words the transcriber mishears and what was said instead, as the voice engine keeps them (its
// `docs/boundary-api.md`, `/hearing-corrections`): all of them. It is the administrator's.
export default defineEventHandler(async (event): Promise<HearingCorrection[]> => {
  await requireAdministrator(event);

  return await hearingCorrections();
});
