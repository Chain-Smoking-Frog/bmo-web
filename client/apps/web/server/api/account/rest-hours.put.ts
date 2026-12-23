import { wording } from "#shared/wording";

import { writeRestWithoutDefaults } from "../../utils/rest-hours";

import type { OwnRestView } from "#shared/rest-hours";

// The providers the reader takes none of the platform's peak hours for.
export default defineEventHandler(async (event): Promise<OwnRestView> => {
  const signed = await signedInUser(event);
  const body = await readBody<{ withoutDefaults?: unknown } | null>(event);

  if (!Array.isArray(body?.withoutDefaults)) throw fail(400, wording("common.error.bad_action"));

  return await writeRestWithoutDefaults(signed, body.withoutDefaults);
});
