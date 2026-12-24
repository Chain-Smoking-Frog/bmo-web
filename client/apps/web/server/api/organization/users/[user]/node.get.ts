import { rosterPerson } from "../../../../utils/account-service";
import { fail } from "../../../../utils/fail";
import { callerOf, organizationFailure } from "../../../../utils/organization";
import { personMachine } from "../../../../utils/person-node";

import { wording } from "#shared/wording";

import type { PersonMachine } from "../../../../utils/person-node";

// The machine a person's account is bound to, whether the hub holds it and agency's records of the nodes it stands
// on (docs/web.md, 「System and organisation」, the units tab): the administrator's for anyone, and a member's for a person the people roster lets them look through, a
// company's head among them; anyone else is answered as if nobody stood there.
export default defineEventHandler(async (event): Promise<PersonMachine> => {
  const signed = await signedInUser(event);
  const user = String(getRouterParam(event, "user") ?? "");

  try {
    if (!signed.administrator && (await rosterPerson(user, callerOf(signed))) === null) throw fail(404, wording("organization.error.not_found"));

    return await personMachine(user);
  } catch (error) {
    throw organizationFailure(error);
  }
});
