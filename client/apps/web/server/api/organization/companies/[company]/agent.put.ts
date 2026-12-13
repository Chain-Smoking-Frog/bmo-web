import { setCompanyBmo } from "../../../../utils/account-service";
import { standOwnBmos } from "../../../../utils/bmo-profile";
import { bmoFailure, bmoNamesOf, idParam, peopleUnder } from "../../../../utils/bmo-routes";
import { callerOf } from "../../../../utils/organization";

import type { CompanyBmoView } from "#shared/bmo-profile";

// A company's default name and call names saved, for the administrator and the company's heads, then applied to the BMO
// of every person of the company (docs/web.md, 「System and organisation」, the BMO tab).
export default defineEventHandler(async (event): Promise<CompanyBmoView> => {
  const signed = await signedInUser(event);
  const company = idParam(event, "company");
  const { name, callNames } = await bmoNamesOf(event);

  try {
    const saved = await setCompanyBmo(company, { name, callNames }, callerOf(signed));

    standOwnBmos(await peopleUnder(company));

    return saved;
  } catch (error) {
    throw bmoFailure(error);
  }
});
