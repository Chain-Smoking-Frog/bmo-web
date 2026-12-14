import { NODE_NAME_MOST, nodeNameFits } from "#shared/person-machine";
import { wording } from "#shared/wording";

import type { MonitorNode } from "#shared/types";

// A node's label set by the administrator from its screen (docs/web.md, 「Monitor screen」): the node service judges
// whether another node reads alike with it, and its refusal comes back in the pack's words.
export default defineEventHandler(async (event): Promise<MonitorNode> => {
  await requireAdministrator(event);

  const name = getRouterParam(event, "name", { decode: true }) ?? "";
  const body = await readBody<{ label?: unknown } | null>(event);
  const label = typeof body?.label === "string" ? body.label.trim() : "";

  if (!nodeNameFits(label)) throw fail(400, wording("hardware.error.node_name", { most: String(NODE_NAME_MOST) }));

  return await labelNode(name, label);
});
