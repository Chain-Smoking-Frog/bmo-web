import { DESIGNATION_CODES, organizationFailure } from "../../../../../utils/organization";
import { designateJudged } from "../../../../../utils/person-node";

import type { UserNode } from "@web/server-client";

// A person's account designated onto a further machine the hub holds, co-owned, beside the one it is bound to: agency
// judges first, in the name of the person signed in, and only once it sets the record is the account service written,
// as the deployment's own; a designation the account service refuses takes agency's record away again, so nothing
// stands in either unit (docs/web.md, 「Organisation settings」, the units tab; docs/accounts.md, 「Invitations and a
// person's machine」).
export default defineEventHandler(async (event): Promise<UserNode> => {
  await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const agent = decodeURIComponent(String(getRouterParam(event, "agent") ?? "")).trim();

  try {
    return await designateJudged(user, agent, event);
  } catch (error) {
    throw organizationFailure(error, DESIGNATION_CODES);
  }
});
