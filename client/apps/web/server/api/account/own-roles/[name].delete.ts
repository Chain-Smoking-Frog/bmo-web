import { removeOwnRole } from "../../../utils/own-roles";

// A role of the reader's own removed, or a supplied one put back as supplied (docs/web.md, 「Settings」, the own-roles
// section).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await removeOwnRole(await signedInUser(event), getRouterParam(event, "name") ?? "");

  return { ok: true };
});
