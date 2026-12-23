import { wording } from "#shared/wording";

import { agentChangeIn, changeOwnAgent } from "../../../utils/own-agents";

// One of the reader's agents laid on another road, `road` null to follow the asker, switched on or off, `enabled`, set
// to use projects or not, `projectUse`, to rest at peak hours or not, `peakRest`, told to work through the peak it
// rests for, `peakWork`, or given its own settings over its role's, a field null following the role or taking its
// default again (docs/web.md, 「Settings」, the own-agents section).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const name = getRouterParam(event, "name") ?? "";
  const change = agentChangeIn(await readBody<unknown>(event).catch(() => null));

  if (name === "" || Object.keys(change).length === 0) throw fail(400, wording("organization.error.bad_request"));

  await changeOwnAgent(await signedInUser(event), name, change);

  return { ok: true };
});
