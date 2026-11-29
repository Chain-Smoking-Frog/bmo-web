import { MACHINE_CODES, callerOf, organizationFailure } from "../../../../../../utils/organization";
import { markDefaultJudged } from "../../../../../../utils/person-node";

import type { UserNode } from "@web/server-client";

// One of a person's machines, the one they are bound to or a designation, marked their default node, the mark on their
// others cleared. Where agency holds the machine's record it judges first, in the name of the person signed in, and the
// account service follows as the deployment's own; a bound machine the hub does not hold yet is the administrator's
// alone (docs/web.md, 「Organisation settings」, the units tab; docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<UserNode> => {
  const signed = await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const agent = decodeURIComponent(String(getRouterParam(event, "agent") ?? "")).trim();

  try {
    return await markDefaultJudged(user, agent, callerOf(signed), event);
  } catch (error) {
    throw organizationFailure(error, MACHINE_CODES);
  }
});
