import { wording } from "#shared/wording";

import { changeOwnAgent, roadIn } from "../../../utils/own-agents";

// One of the reader's agents laid on another road, `road` null to follow the asker, switched on or off, `enabled`, or
// set to use projects or not, `projectUse` (docs/web.md, 「Settings」, the own-agents section).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const name = getRouterParam(event, "name") ?? "";
  const body = await readBody<{ road?: unknown; enabled?: unknown; projectUse?: unknown }>(event).catch(() => ({}) as { road?: unknown; enabled?: unknown; projectUse?: unknown });
  const road = roadIn(body?.road);
  const enabled = typeof body?.enabled === "boolean" ? body.enabled : undefined;
  const projectUse = typeof body?.projectUse === "boolean" ? body.projectUse : undefined;

  if (name === "" || (road === undefined && enabled === undefined && projectUse === undefined)) throw fail(400, wording("organization.error.bad_request"));

  await changeOwnAgent(await signedInUser(event), name, { road, enabled, projectUse });

  return { ok: true };
});
