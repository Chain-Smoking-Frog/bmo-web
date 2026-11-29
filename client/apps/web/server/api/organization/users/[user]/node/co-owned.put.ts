import { fail } from "../../../../../utils/fail";
import { CO_OWNING_CODES, callerOf, organizationFailure } from "../../../../../utils/organization";
import { coOwnJudged } from "../../../../../utils/person-node";

import { wording } from "#shared/wording";

import type { UserNode } from "@web/server-client";

// A person's machine declared co-owned with other accounts, or no longer co-owned, so a second account may be bound
// to it. Where the hub holds the machine agency judges first, in the name of the person signed in, and the account
// service follows as the deployment's own; a machine not yet held is the administrator's alone (docs/web.md,
// 「Organisation settings」, the units tab; docs/accounts.md, 「Invitations and a person's machine」).
export default defineEventHandler(async (event): Promise<UserNode> => {
  const signed = await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");
  const body = await readBody<{ coOwned?: unknown } | null>(event);

  if (typeof body?.coOwned !== "boolean") throw fail(400, wording("organization.error.bad_request"));

  try {
    return await coOwnJudged(user, body.coOwned, callerOf(signed), event);
  } catch (error) {
    throw organizationFailure(error, CO_OWNING_CODES);
  }
});
