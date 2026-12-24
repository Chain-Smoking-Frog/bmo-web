import { MACHINE_CODES, organizationFailure } from "../../../../../../utils/organization";
import { markDefaultJudged } from "../../../../../../utils/person-node";

import type { PersonMachine } from "../../../../../../utils/person-node";

// One of a person's nodes, the bound machine's or a designation, marked their default node: agency's record set in
// the name of the person signed in, agency clearing the mark on their others and judging who may (docs/web.md,
// 「System and organisation」, the units tab; docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<PersonMachine> => {
  await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const node = decodeURIComponent(String(getRouterParam(event, "node") ?? "")).trim();

  try {
    return await markDefaultJudged(user, node, event);
  } catch (error) {
    throw organizationFailure(error, MACHINE_CODES);
  }
});
