import { fail } from "../../../utils/fail";
import { organizationFailure } from "../../../utils/organization";
import { ownerKeyOf } from "../../../utils/owner-key";
import { coOwnJudged } from "../../../utils/person-node";

import { wording } from "#shared/wording";

import type { PersonMachine } from "../../../utils/person-node";

// The reader's own bound machine declared co-owned or no longer, from the settings' machine section (docs/web.md,
// 「Settings」, the machine section): agency's record of it set in the reader's name, agency judging whether they may.
// The route names no user, so no one reaches another person's machine through it.
export default defineEventHandler(async (event): Promise<PersonMachine> => {
  const key = ownerKeyOf(await signedInUser(event));
  const body = await readBody<{ coOwned?: unknown } | null>(event);

  if (key === null) throw fail(404, wording("machines.error.no_account"));
  if (typeof body?.coOwned !== "boolean") throw fail(400, wording("machines.error.failed"));

  try {
    return await coOwnJudged(key, body.coOwned, event);
  } catch (error) {
    throw organizationFailure(error);
  }
});
