import { isOwnRoad } from "#shared/own-agents";
import { wording } from "#shared/wording";

import { fail } from "../../../../utils/fail";
import { changeDeclaration, orgAgentsFailure } from "../../../../utils/organisation-supply";

import type { DeclarationChange } from "../../../../utils/organisation-supply";

// The platform's declaration changed (docs/web.md, 「System and organisation」, the agents tab with the platform chosen), the administrator's: `road` — a provider, a model
// and an effort, or null to follow the asker —, `enabled` and `editable`, any of them.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireAdministrator(event);

  const unit = null;
  const name = getRouterParam(event, "name") ?? "";
  const body = await readBody<{ road?: unknown; enabled?: unknown; editable?: unknown }>(event).catch(() => ({}) as Record<string, unknown>);
  const change: DeclarationChange = {};

  if (body?.road === null) change.road = null;
  else if (isOwnRoad(body?.road)) change.road = { provider: body.road.provider, model: body.road.model, effort: body.road.effort ?? null };
  else if (body?.road !== undefined) throw fail(400, wording("organization.error.bad_request"));
  if (typeof body?.enabled === "boolean") change.enabled = body.enabled;
  if (typeof body?.editable === "boolean") change.editable = body.editable;
  if (name === "" || Object.keys(change).length === 0) throw fail(400, wording("organization.error.bad_request"));

  try {
    await changeDeclaration(event, unit, name, change);
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
