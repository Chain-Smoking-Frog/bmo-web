import { accountsRuleAt } from "../../../utils/accounts-rule";
import { orgAgentsFailure } from "../../../utils/organisation-supply";

import type { AccountsRuleView } from "#shared/organisation-supply";

// The platform's personal-account rule, the administrator's (docs/web.md, 「System and organisation」, the supply tab
// with the platform chosen).
export default defineEventHandler(async (event): Promise<AccountsRuleView> => {
  const signed = await requireAdministrator(event);

  try {
    return await accountsRuleAt("platform", signed);
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
