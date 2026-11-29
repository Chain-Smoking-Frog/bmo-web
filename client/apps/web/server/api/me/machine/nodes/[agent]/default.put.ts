import { fail } from "../../../../../utils/fail";
import { CO_OWNING_CODES, callerOf, organizationFailure } from "../../../../../utils/organization";
import { ownerKeyOf } from "../../../../../utils/owner-key";
import { markDefaultJudged } from "../../../../../utils/person-node";

import { wording } from "#shared/wording";

import type { UserNode } from "@web/server-client";

// One of the reader's own machines marked their default node, from the settings' machine section (docs/web.md,
// 「Settings」, the machine section): agency judges it first in the reader's name, and the account service follows as
// the deployment's own. The route names no user, so no one reaches another person's machines through it.
export default defineEventHandler(async (event): Promise<UserNode> => {
  const signed = await signedInUser(event);
  const key = ownerKeyOf(signed);
  const agent = decodeURIComponent(String(getRouterParam(event, "agent") ?? "")).trim();

  if (key === null) throw fail(404, wording("machines.error.no_account"));

  try {
    return await markDefaultJudged(key, agent, callerOf(signed), event);
  } catch (error) {
    throw organizationFailure(error, CO_OWNING_CODES);
  }
});
