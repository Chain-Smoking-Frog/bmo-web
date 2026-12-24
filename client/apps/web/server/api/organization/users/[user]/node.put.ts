import { MACHINE_CODES, callerOf, organizationFailure } from "../../../../utils/organization";
import { rebindJudged } from "../../../../utils/person-node";

import type { Rebound } from "@web/server-client";

// A person's account bound to another machine, the one named or a fresh name, and set as their node in agency at once
// where the hub and the node service hold it already, in the name of the administrator signed in, co-owned where the
// body says so or another account stands on it; otherwise the proof sets it once it attaches. The machine it was
// bound to before leaves agency's records with the binding. A machine agency refuses leaves the account bound as it
// was (docs/web.md, 「System and organisation」, the units tab; docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<Rebound> => {
  const signed = await requireAdministrator(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const body = await readBody<{ agent?: unknown; coOwned?: unknown } | null>(event);
  const agent = typeof body?.agent === "string" && body.agent.trim() !== "" ? body.agent.trim() : null;

  try {
    return await rebindJudged(user, agent, body?.coOwned === true, callerOf(signed), event);
  } catch (error) {
    throw organizationFailure(error, MACHINE_CODES);
  }
});
