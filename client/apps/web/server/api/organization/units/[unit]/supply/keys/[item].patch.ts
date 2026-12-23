import { wording } from "#shared/wording";

import { unitNumber } from "../../../../../../utils/organization";
import { orgAgentsFailure, switchKey } from "../../../../../../utils/organisation-supply";

// One of the unit's keys turned on or off, or an account of it renamed (docs/web.md, 「System and organisation」, the
// supply tab): `enabled`, `name` or both.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireUserSession(event);

  const unit = unitNumber(getRouterParam(event, "unit"));
  const item = String(getRouterParam(event, "item") ?? "");
  const body = await readBody<{ enabled?: unknown; name?: unknown }>(event).catch(() => ({}) as { enabled?: unknown; name?: unknown });
  const change: { enabled?: boolean; name?: string } = {};

  if (typeof body?.enabled === "boolean") change.enabled = body.enabled;
  else if (body?.enabled !== undefined) throw fail(400, wording("organization.error.bad_request"));
  if (typeof body?.name === "string" && body.name.trim() !== "") change.name = body.name.trim();
  else if (body?.name !== undefined) throw fail(400, wording("organization.error.bad_request"));
  if (item === "" || Object.keys(change).length === 0) throw fail(400, wording("organization.error.bad_request"));

  try {
    await switchKey(event, unit, item, change);
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
