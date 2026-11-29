import { reachedUnit, unitNodes } from "../../../../utils/unit-nodes";

import type { UnitNode } from "../../../../utils/unit-nodes";

// The nodes a unit holds, for the chart's organisation nodes (docs/web.md, 「System and organisation」, its chart), read from
// agency in the name of the person signed in.
export default defineEventHandler(async (event): Promise<UnitNode[]> => {
  return await unitNodes(await reachedUnit(await signedInUser(event), getRouterParam(event, "unit")), event);
});
