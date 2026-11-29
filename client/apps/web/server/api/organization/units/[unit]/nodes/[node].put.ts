import { fail } from "../../../../../utils/fail";
import { giveUnitNode, reachedUnit } from "../../../../../utils/unit-nodes";

import { wording } from "#shared/wording";

// A node given to a unit, beside the ones it holds, in the name of the person signed in: agency gives it on the
// administrator's call, or on a head's who delegates it down from a unit they head that holds it (docs/web.md,
// 「System and organisation」, its chart).
export default defineEventHandler(async (event): Promise<void> => {
  const unit = await reachedUnit(await signedInUser(event), getRouterParam(event, "unit"));
  const node = decodeURIComponent(String(getRouterParam(event, "node") ?? "")).trim();

  if (node === "") throw fail(400, wording("organization.error.bad_request"));

  await giveUnitNode(unit, node, event);
  setResponseStatus(event, 204);
});
