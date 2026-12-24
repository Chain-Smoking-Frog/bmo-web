import { fail } from "../../../../../utils/fail";
import { organizationFailure } from "../../../../../utils/organization";
import { coOwnJudged } from "../../../../../utils/person-node";

import { wording } from "#shared/wording";

import type { PersonMachine } from "../../../../../utils/person-node";

// A person's bound machine declared co-owned with other accounts, or no longer co-owned: agency's record of it set in
// the name of the person signed in, agency judging whether they may; a machine agency holds no record of yet is
// refused (docs/web.md, 「System and organisation」, the units tab; docs/accounts.md, 「Invitations and a person's
// machine」).
export default defineEventHandler(async (event): Promise<PersonMachine> => {
  await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const body = await readBody<{ coOwned?: unknown } | null>(event);

  if (typeof body?.coOwned !== "boolean") throw fail(400, wording("organization.error.bad_request"));

  try {
    return await coOwnJudged(user, body.coOwned, event);
  } catch (error) {
    throw organizationFailure(error);
  }
});
