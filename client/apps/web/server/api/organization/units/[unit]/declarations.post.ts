import { wording } from "#shared/wording";

import { fail } from "../../../../utils/fail";
import { unitNumber } from "../../../../utils/organization";
import { declare, orgAgentsFailure } from "../../../../utils/organisation-supply";

// An agent of a role declared for a unit's people (docs/web.md, 「System and organisation」, the agents tab): `role`.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const unit = unitNumber(getRouterParam(event, "unit"));
  const body = await readBody<{ role?: unknown }>(event).catch(() => ({}) as Record<string, unknown>);
  const role = typeof body?.role === "string" && body.role !== "" ? body.role : undefined;

  if (role === undefined) throw fail(400, wording("organization.error.bad_request"));

  try {
    await declare(event, unit, role);
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
