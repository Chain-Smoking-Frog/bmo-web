import { organizationFailure } from "../../../../../utils/organization";
import { designateJudged } from "../../../../../utils/person-node";

import type { PersonMachine } from "../../../../../utils/person-node";

// A person's account designated onto a further node, by the node service's name, co-owned, beside the one it is
// bound to: agency's record set in the name of the person signed in, agency judging who may (docs/web.md,
// 「System and organisation」, the units tab; docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<PersonMachine> => {
  await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const node = decodeURIComponent(String(getRouterParam(event, "node") ?? "")).trim();

  try {
    return await designateJudged(user, node, event);
  } catch (error) {
    throw organizationFailure(error);
  }
});
