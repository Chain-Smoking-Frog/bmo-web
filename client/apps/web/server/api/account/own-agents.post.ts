import { AGENT_LABEL_MOST } from "#shared/own-agents";
import { wording } from "#shared/wording";

import { addOwnAgent, roadIn } from "../../utils/own-agents";

// An agent of the reader's own added to a role: `role`, `label` where they name it and `road` where they name one,
// answered with the name it is keyed by (docs/web.md, 「Settings」, the own-agents section).
export default defineEventHandler(async (event): Promise<{ name: string }> => {
  const body = await readBody<{ role?: unknown; label?: unknown; road?: unknown }>(event).catch(() => ({}) as { role?: unknown; label?: unknown; road?: unknown });
  const role = typeof body?.role === "string" && body.role !== "" ? body.role : null;

  if (role === null) throw fail(400, wording("organization.error.bad_request"));
  if (body?.label !== undefined && body.label !== null && typeof body.label !== "string") throw fail(400, wording("own_agents.error.bad_label"));

  const label = typeof body?.label === "string" && body.label.trim() !== "" ? body.label.trim() : null;

  if (label !== null && [...label].length > AGENT_LABEL_MOST) throw fail(422, wording("own_agents.error.bad_label"));

  const road = roadIn(body?.road);

  return { name: await addOwnAgent(await signedInUser(event), role, label, road ?? undefined) };
});
