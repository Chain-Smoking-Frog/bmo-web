import { fail } from "../../../utils/fail";
import { CO_OWNING_CODES, callerOf, organizationFailure } from "../../../utils/organization";
import { ownerKeyOf } from "../../../utils/owner-key";
import { coOwnJudged } from "../../../utils/person-node";

import { wording } from "#shared/wording";

import type { UserNode } from "@web/server-client";

// The reader's own bound machine declared co-owned or no longer, from the settings' machine section (docs/web.md,
// 「Settings」, the machine section): agency judges it first in the reader's name, and the account service follows as
// the deployment's own. The route names no user, so no one reaches another person's machine through it.
export default defineEventHandler(async (event): Promise<UserNode> => {
  const signed = await signedInUser(event);
  const key = ownerKeyOf(signed);
  const body = await readBody<{ coOwned?: unknown } | null>(event);

  if (key === null) throw fail(404, wording("machines.error.no_account"));
  if (typeof body?.coOwned !== "boolean") throw fail(400, wording("machines.error.failed"));

  try {
    return await coOwnJudged(key, body.coOwned, callerOf(signed), event);
  } catch (error) {
    throw organizationFailure(error, CO_OWNING_CODES);
  }
});
