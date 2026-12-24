import { renewInvite } from "../../../utils/account-service";
import { inviteFailure } from "../../../utils/invites";
import { callerOf } from "../../../utils/organization";

import type { Invite } from "@web/server-client";

// An invitation given a fresh link by whoever made it, or the administrator: an open one, or one whose account waits
// for its machine, its old link opening nothing (docs/web.md, 「System and organisation」, the invitations tab).
export default defineEventHandler(async (event): Promise<Invite> => {
  const signed = await signedInUser(event);

  try {
    return await renewInvite(String(getRouterParam(event, "token") ?? ""), callerOf(signed));
  } catch (error) {
    throw inviteFailure(error);
  }
});
