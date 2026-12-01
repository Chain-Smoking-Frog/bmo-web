import { wording } from "#shared/wording";

import { unitNumber } from "../../../../../../utils/organization";
import { changeUnitProvider, isDelegation, isProviderCode, orgAgentsFailure } from "../../../../../../utils/organisation-supply";

// One provider closed at a unit or following above again, its delegation, and the unit's own list of its withheld
// models (docs/web.md, 「System and organisation」, the supply tab's providers and models): `closed`, true or false, `delegation`,
// `allow`, `lock` or `inherit`, and `withheld`, the model ids, an empty list to follow above; any of them.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const unit = unitNumber(getRouterParam(event, "unit"));
  const provider = getRouterParam(event, "provider");
  const body = await readBody<{ closed?: unknown; delegation?: unknown; withheld?: unknown }>(event).catch(() => ({}) as Record<string, unknown>);
  const closed = typeof body?.closed === "boolean" ? body.closed : undefined;
  const delegation = isDelegation(body?.delegation) ? body.delegation : undefined;
  const withheld = Array.isArray(body?.withheld) && body.withheld.every((one) => typeof one === "string" && one !== "") ? (body.withheld as string[]) : undefined;

  if (!isProviderCode(provider) || (closed === undefined && delegation === undefined && withheld === undefined)) throw fail(400, wording("organization.error.bad_request"));

  try {
    await changeUnitProvider(event, unit, provider, { closed, delegation, withheld }, await signedInUser(event));
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
