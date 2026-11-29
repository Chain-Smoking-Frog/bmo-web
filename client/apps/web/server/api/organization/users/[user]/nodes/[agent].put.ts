import { designateNode, undesignateNode } from "../../../../../utils/account-service";
import { DESIGNATION_CODES, callerOf, organizationFailure } from "../../../../../utils/organization";
import { setDesignation } from "../../../../../utils/person-node";

import type { UserNode } from "@web/server-client";

// A person's account designated onto a further machine the hub holds, shared, beside the one it is bound to, and set in
// agency as a node it stands on at once; a designation agency refuses is taken away again, so nothing stands in either
// unit (docs/web.md, 「Organisation settings」, the units tab; docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<UserNode> => {
  const signed = await requireAdministrator(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const agent = decodeURIComponent(String(getRouterParam(event, "agent") ?? "")).trim();
  const caller = callerOf(signed);

  try {
    const designated = await designateNode(user, agent, caller);

    try {
      await setDesignation(user, agent);
    } catch (refusal) {
      await undesignateNode(user, agent, caller).catch((error: unknown) => console.error(`account ${user}: its designation onto ${agent} could not be taken back: ${String(error)}`));
      throw refusal;
    }

    return designated;
  } catch (error) {
    throw organizationFailure(error, DESIGNATION_CODES);
  }
});
