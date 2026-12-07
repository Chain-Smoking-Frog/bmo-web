import { AccountRefusal, AccountServiceDown } from "../../../../utils/account-service";
import { fail } from "../../../../utils/fail";
import { makeInstall } from "../../../../utils/node-installs";
import { callerOf } from "../../../../utils/organization";
import { ownerKeyOf } from "../../../../utils/owner-key";

import { wording } from "#shared/wording";

import type { NodeInstall } from "@web/server-client";

// A node added to the reader's own account by an install line, from the settings' machine section (docs/web.md,
// 「Settings」, the machine section; docs/accounts.md, 「A node added by an install code」). The route names no user:
// the install is the reader's own, so the node it adds is theirs.
export default defineEventHandler(async (event): Promise<NodeInstall> => {
  const signed = await signedInUser(event);
  const key = ownerKeyOf(signed);

  if (key === null) throw fail(404, wording("machines.error.no_account"));

  try {
    const install = await makeInstall(key, callerOf(signed), event);

    setResponseStatus(event, 201);
    setResponseHeader(event, "cache-control", "no-store");

    return install;
  } catch (error) {
    throw installFailure(error);
  }
});

function installFailure(error: unknown): Error {
  if (error instanceof AccountServiceDown) return fail(503, wording("machines.error.unreachable"));
  if (error instanceof AccountRefusal && error.code === "no-hub") return fail(503, wording("machines.error.install_no_hub"));

  return fail(error instanceof AccountRefusal ? 502 : 500, wording("machines.error.install_failed"));
}
