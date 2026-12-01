import { wording } from "#shared/wording";

import { fail } from "../../../utils/fail";
import { declare, orgAgentsFailure } from "../../../utils/organisation-supply";

// An agent of a role declared for every person whose units declare none of its role (docs/web.md, 「System and organisation」, the agents tab with the platform chosen), the administrator's: `role`.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireAdministrator(event);

  const unit = null;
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
