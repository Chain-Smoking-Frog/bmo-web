import { wording } from "#shared/wording";

import { changeOwnRole, roleChangeIn } from "../../../utils/own-roles";

// A role of the reader's own changed, or what they write over a supplied one and whether it is off for them; a
// supplied role's field given as null follows the role again (docs/web.md, 「Settings」, the own-roles section).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  const name = getRouterParam(event, "name") ?? "";
  const change = roleChangeIn(await readBody(event).catch(() => ({})));

  if (name === "" || Object.keys(change).length === 0) throw fail(400, wording("organization.error.bad_request"));

  await changeOwnRole(await signedInUser(event), name, change);

  return { ok: true };
});
