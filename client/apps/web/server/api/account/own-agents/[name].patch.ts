import { wording } from "#shared/wording";

import { changeOwnAgent, roadIn } from "../../../utils/own-agents";

type Body = { road?: unknown; enabled?: unknown; projectUse?: unknown; peakRest?: unknown; peakWork?: unknown };

// One of the reader's agents laid on another road, `road` null to follow the asker, switched on or off, `enabled`, set
// to use projects or not, `projectUse`, to rest at peak hours or not, `peakRest`, or told to work through the peak it
// rests for, `peakWork` (docs/web.md, 「Settings」, the own-agents section).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const name = getRouterParam(event, "name") ?? "";
  const body = await readBody<Body>(event).catch(() => ({}) as Body);
  const road = roadIn(body?.road);
  const flag = (value: unknown): boolean | undefined => (typeof value === "boolean" ? value : undefined);
  const change = { road, enabled: flag(body?.enabled), projectUse: flag(body?.projectUse), peakRest: flag(body?.peakRest), peakWork: flag(body?.peakWork) };

  if (name === "" || Object.values(change).every((value) => value === undefined)) throw fail(400, wording("organization.error.bad_request"));

  await changeOwnAgent(await signedInUser(event), name, change);

  return { ok: true };
});
