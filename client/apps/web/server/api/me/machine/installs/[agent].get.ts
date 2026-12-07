import { AccountRefusal, AccountServiceDown } from "../../../../utils/account-service";
import { fail } from "../../../../utils/fail";
import { installView } from "../../../../utils/node-installs";
import { callerOf } from "../../../../utils/organization";
import { ownerKeyOf } from "../../../../utils/owner-key";

import { wording } from "#shared/wording";

import type { InstallView } from "../../../../utils/node-installs";

// One install of the reader's own, as the machine section's install dialog polls it: waiting for its machine, its
// machine set as the reader's node, or closed (docs/accounts.md, 「A node added by an install code」).
export default defineEventHandler(async (event): Promise<InstallView> => {
  const signed = await signedInUser(event);
  const key = ownerKeyOf(signed);

  if (key === null) throw fail(404, wording("machines.error.no_account"));

  try {
    return await installView(key, String(getRouterParam(event, "agent") ?? ""), callerOf(signed));
  } catch (error) {
    if (error instanceof AccountServiceDown) throw fail(503, wording("machines.error.unreachable"));
    if (error instanceof AccountRefusal && error.code === "not-found") throw fail(404, wording("machines.error.install_none"));

    throw fail(error instanceof AccountRefusal ? 502 : 500, wording("machines.error.install_failed"));
  }
});
