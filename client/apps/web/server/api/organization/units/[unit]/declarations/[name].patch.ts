import { isDeclarationGroups } from "#shared/organisation-supply";
import { isOwnRoad } from "#shared/own-agents";
import { wording } from "#shared/wording";

import { fail } from "../../../../../utils/fail";
import { unitNumber } from "../../../../../utils/organization";
import { changeDeclaration, orgAgentsFailure } from "../../../../../utils/organisation-supply";

import type { DeclarationChange } from "../../../../../utils/organisation-supply";

// A unit's declaration changed (docs/web.md, 「System and organisation」, the agents tab): `road` — a provider, a model
// and an effort, or null to follow the asker —, `enabled`, `fixed`, the groups its people may not change, and `locked`, whether it locks its role
// against the links below, any of them.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const unit = unitNumber(getRouterParam(event, "unit"));
  const name = getRouterParam(event, "name") ?? "";
  const body = await readBody<{ road?: unknown; enabled?: unknown; fixed?: unknown; locked?: unknown }>(event).catch(() => ({}) as Record<string, unknown>);
  const change: DeclarationChange = {};

  if (body?.road === null) change.road = null;
  else if (isOwnRoad(body?.road)) change.road = { provider: body.road.provider, model: body.road.model, effort: body.road.effort ?? null };
  else if (body?.road !== undefined) throw fail(400, wording("organization.error.bad_request"));
  if (typeof body?.enabled === "boolean") change.enabled = body.enabled;
  if (isDeclarationGroups(body?.fixed)) change.fixed = [...new Set(body.fixed)];
  else if (body?.fixed !== undefined) throw fail(400, wording("organization.error.bad_request"));
  if (typeof body?.locked === "boolean") change.locked = body.locked;
  if (name === "" || Object.keys(change).length === 0) throw fail(400, wording("organization.error.bad_request"));

  try {
    await changeDeclaration(event, unit, name, change);
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
