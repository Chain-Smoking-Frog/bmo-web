import { wording } from "#shared/wording";

import { addOwnRepository } from "../../utils/organisation-agents";
import { orgAgentsFailure } from "../../utils/organisation-supply";

// A repository added under the reader's own account, in the reader's name (docs/web.md, 「Settings」, the own repositories): `name`,
// `path`, the base checkout's directory, and `label`, or none.
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await signedInUser(event);

  const body = await readBody<{ name?: unknown; label?: unknown; path?: unknown }>(event).catch(() => ({}) as Record<string, unknown>);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const path = typeof body?.path === "string" ? body.path.trim() : "";
  const label = typeof body?.label === "string" && body.label.trim() !== "" ? body.label.trim() : null;

  if (name === "" || path === "") throw fail(400, wording("organization.error.bad_request"));

  try {
    await addOwnRepository(event, { name, label, path });
  } catch (error) {
    throw orgAgentsFailure(error);
  }

  return { ok: true };
});
