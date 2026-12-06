import { wording } from "#shared/wording";

import { accountsRuleAt, changeAccountsRule, isAccountsRule } from "../../../../../utils/accounts-rule";
import { unitNumber } from "../../../../../utils/organization";
import { isDelegation, orgAgentsFailure } from "../../../../../utils/organisation-supply";

import type { AccountsRuleView } from "#shared/organisation-supply";

// A unit's personal-account rule changed: `rule`, `both`, `shared`, `personal` or null to follow above, and
// `delegation`, `allow`, `lock` or `inherit`, either or both; answered with the rule as it now stands.
export default defineEventHandler(async (event): Promise<AccountsRuleView> => {
  const unit = unitNumber(getRouterParam(event, "unit"));
  const body = await readBody<{ rule?: unknown; delegation?: unknown }>(event).catch(() => ({}) as { rule?: unknown; delegation?: unknown });
  const rule = body?.rule === null ? null : isAccountsRule(body?.rule) ? body.rule : undefined;
  const delegation = isDelegation(body?.delegation) ? body.delegation : undefined;

  if (rule === undefined && delegation === undefined) throw fail(400, wording("organization.error.bad_request"));

  const signed = await signedInUser(event);

  try {
    await changeAccountsRule(`unit:${unit}`, { rule, delegation }, signed);

    return await accountsRuleAt(`unit:${unit}`, signed);
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
