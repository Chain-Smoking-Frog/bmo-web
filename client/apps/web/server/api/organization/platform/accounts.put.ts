import { wording } from "#shared/wording";

import { accountsRuleAt, changeAccountsRule, isAccountsRule } from "../../../utils/accounts-rule";
import { isDelegation, orgAgentsFailure } from "../../../utils/organisation-supply";

import type { AccountsRuleView } from "#shared/organisation-supply";

// The platform's personal-account rule changed, the administrator's: `rule`, `both`, `shared` or `personal`, and
// `delegation`, `allow`, `lock` or `inherit`, either or both; answered with the rule as it now stands.
export default defineEventHandler(async (event): Promise<AccountsRuleView> => {
  const signed = await requireAdministrator(event);
  const body = await readBody<{ rule?: unknown; delegation?: unknown }>(event).catch(() => ({}) as { rule?: unknown; delegation?: unknown });
  const rule = isAccountsRule(body?.rule) ? body.rule : undefined;
  const delegation = isDelegation(body?.delegation) ? body.delegation : undefined;

  if (rule === undefined && delegation === undefined) throw fail(400, wording("organization.error.bad_request"));

  try {
    await changeAccountsRule("platform", { rule, delegation }, signed);

    return await accountsRuleAt("platform", signed);
  } catch (error) {
    throw orgAgentsFailure(error);
  }
});
