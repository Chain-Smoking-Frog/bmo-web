import { rebindNode } from "../../../../utils/account-service";
import { MACHINE_CODES, callerOf, organizationFailure } from "../../../../utils/organization";
import { followRecord, heldTogether, leaveFormerMachine } from "../../../../utils/person-node";

import type { Rebound } from "@web/server-client";

// A person's account bound to another machine, the one named or a fresh name, co-owned where the body says so, and set
// as their node in agency at once where the hub holds it already, in the name of the administrator signed in;
// otherwise the proof sets it once it attaches. The
// machine it was bound to before leaves agency's records with the binding, unless a designation keeps the account
// there. A machine agency refuses leaves the account bound as it was (docs/web.md, 「Organisation settings」, the units tab;
// docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<Rebound> => {
  const signed = await requireAdministrator(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const body = await readBody<{ agent?: unknown; coOwned?: unknown } | null>(event);
  const agent = typeof body?.agent === "string" && body.agent.trim() !== "" ? body.agent.trim() : null;
  const coOwned = body?.coOwned === true;
  const caller = callerOf(signed);

  try {
    return await heldTogether(
      user,
      caller,
      () => rebindNode(user, agent, coOwned, caller),
      async (rebound, before) => {
        if (rebound.attached) await followRecord(user, rebound.agent, event);
        await leaveFormerMachine(user, before, rebound);
      }
    );
  } catch (error) {
    throw organizationFailure(error, MACHINE_CODES);
  }
});
