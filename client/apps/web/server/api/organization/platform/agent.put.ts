import { listUsers, setPlatformBmo } from "../../../utils/account-service";
import { standOwnBmos } from "../../../utils/bmo-profile";
import { bmoFailure, bmoNamesOf } from "../../../utils/bmo-routes";
import { callerOf } from "../../../utils/organization";

import type { CompanyBmoView } from "#shared/bmo-profile";

// The platform's own default name and call names saved, the administrator's, then applied to every person's BMO, since
// any company setting none follows it (docs/web.md, 「System and organisation」, the agents tab with the platform chosen).
export default defineEventHandler(async (event): Promise<CompanyBmoView> => {
  const signed = await requireAdministrator(event);
  const { name, callNames } = await bmoNamesOf(event);

  try {
    const caller = callerOf(signed);
    const saved = await setPlatformBmo({ name, callNames }, caller);

    standOwnBmos((await listUsers(caller)).map((one) => Number(one.user)).filter((user) => Number.isSafeInteger(user)));

    return saved;
  } catch (error) {
    throw bmoFailure(error);
  }
});
