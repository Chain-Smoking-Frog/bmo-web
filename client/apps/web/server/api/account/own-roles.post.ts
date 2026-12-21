import { wording } from "#shared/wording";

import { addOwnRole, roleChangeIn } from "../../utils/own-roles";

// A role of the reader's own added: `name`, `label`, `line` and `bundles`, with what else they wrote, answered with
// the name it is keyed by (docs/web.md, 「Settings」, the own-roles section).
export default defineEventHandler(async (event): Promise<{ name: string }> => {
  const body = await readBody<{ name?: unknown }>(event).catch(() => ({}) as { name?: unknown });
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const change = roleChangeIn(body);

  if (name === "" || change.label === undefined || change.line === undefined || !Array.isArray(change.bundles) || change.off !== undefined) {
    throw fail(400, wording("organization.error.bad_request"));
  }

  return { name: await addOwnRole(await signedInUser(event), name, change) };
});
