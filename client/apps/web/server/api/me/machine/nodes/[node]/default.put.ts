import { fail } from "../../../../../utils/fail";
import { organizationFailure } from "../../../../../utils/organization";
import { ownerKeyOf } from "../../../../../utils/owner-key";
import { markDefaultJudged } from "../../../../../utils/person-node";

import { wording } from "#shared/wording";

import type { PersonMachine } from "../../../../../utils/person-node";

// One of the reader's own nodes marked their default, from the settings' machine section (docs/web.md, 「Settings」,
// the machine section): agency's record set in the reader's name, agency clearing the mark on their others. The
// route names no user, so no one reaches another person's machines through it.
export default defineEventHandler(async (event): Promise<PersonMachine> => {
  const key = ownerKeyOf(await signedInUser(event));
  const node = decodeURIComponent(String(getRouterParam(event, "node") ?? "")).trim();

  if (key === null) throw fail(404, wording("machines.error.no_account"));

  try {
    return await markDefaultJudged(key, node, event);
  } catch (error) {
    throw organizationFailure(error);
  }
});
