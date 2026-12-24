import { shareDecisionFailure } from "../../../../utils/invites";
import { approveShare } from "../../../../utils/machine-shares";
import { callerOf } from "../../../../utils/organization";

import type { ShareAnswer } from "@web/server-client";

// An ask to share a machine approved by the administrator, a head of everyone on it or the machine's holder: agency
// sets the holders' records co-owned first in the decider's name, and the share is bound only once it accepts
// (docs/web.md, 「System and organisation」, the invitations tab; docs/accounts.md, 「A machine shared at an
// invitation's ask」).
export default defineEventHandler(async (event): Promise<ShareAnswer> => {
  const signed = await signedInUser(event);

  try {
    return await approveShare(String(getRouterParam(event, "user") ?? ""), callerOf(signed), event);
  } catch (error) {
    throw shareDecisionFailure(error);
  }
});
