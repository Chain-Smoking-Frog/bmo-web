import { rosterPerson, userNode } from "../../../../utils/account-service";
import { fail } from "../../../../utils/fail";
import { callerOf, organizationFailure } from "../../../../utils/organization";

import { wording } from "#shared/wording";

import type { UserNode } from "@web/server-client";

// The machine a person's account is bound to and whether the hub holds it (docs/web.md, 「Organisation settings」, the
// units tab): the administrator's for anyone, and a member's for a person the people roster lets them look through, a
// company's head among them; anyone else is answered as if nobody stood there.
export default defineEventHandler(async (event): Promise<UserNode> => {
  const signed = await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");

  try {
    if (!signed.administrator && (await rosterPerson(user, callerOf(signed))) === null) throw fail(404, wording("organization.error.not_found"));

    return await userNode(user);
  } catch (error) {
    throw organizationFailure(error);
  }
});
