import { accountsRuleAt } from "../../../../../utils/accounts-rule";
import { unitNumber } from "../../../../../utils/organization";
import { orgAgentsFailure } from "../../../../../utils/organisation-supply";

import type { AccountsRuleView } from "#shared/organisation-supply";

// A unit's personal-account rule as the reader stands to it (docs/web.md, 「System and organisation」, the supply tab).
export default defineEventHandler(async (event): Promise<AccountsRuleView> => {
  const unit = unitNumber(getRouterParam(event, "unit"));

  try {
    return await accountsRuleAt(`unit:${unit}`, await signedInUser(event));
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
