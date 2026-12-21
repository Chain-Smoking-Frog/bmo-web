import { wording } from "#shared/wording";

import { heardOf, hearingCorrections, setHearingCorrection } from "../utils/voice";

import type { HearingCorrection } from "#shared/types";

// The words the transcriber mishears and what was said instead, as the voice engine keeps them (its
// `docs/boundary-api.md`, `/hearing-corrections`): one written; answers them all.
export default defineEventHandler(async (event): Promise<HearingCorrection[]> => {
  await requireAdministrator(event);

  const body = await readBody<{ heard?: unknown; meant?: unknown }>(event);
  const heard = heardOf(body?.heard);

  if (typeof body?.meant !== "string") throw fail(400, wording("hearing.error.bad_request"));

  await setHearingCorrection(heard, body.meant);

  return await hearingCorrections();
});
