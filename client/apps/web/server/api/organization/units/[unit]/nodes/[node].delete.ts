import { fail } from "../../../../../utils/fail";
import { reachedUnit, takeUnitNode } from "../../../../../utils/unit-nodes";

import { wording } from "#shared/wording";

// A node taken from a unit in the name of the person signed in, the designations onto it standing (docs/web.md,
// 「System and organisation」, its chart).
export default defineEventHandler(async (event): Promise<void> => {
  const unit = await reachedUnit(await signedInUser(event), getRouterParam(event, "unit"));
  const node = decodeURIComponent(String(getRouterParam(event, "node") ?? "")).trim();

  if (node === "") throw fail(400, wording("organization.error.bad_request"));

  await takeUnitNode(unit, node, event);
  setResponseStatus(event, 204);
});
