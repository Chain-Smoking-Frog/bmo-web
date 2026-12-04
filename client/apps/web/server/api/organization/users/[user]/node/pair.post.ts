import { approveUserPairing } from "../../../../../utils/account-service";
import { callerOf } from "../../../../../utils/organization";
import { pairingFailure } from "../../../../../utils/pairings";

import { wording } from "#shared/wording";

import type { PairingApproved } from "@web/server-client";

// The desktop app's pairing approved by the administrator for a person's account, from the person's machine dialog
// (docs/web.md, 「Organisation settings」, the machine dialog; docs/accounts.md, 「Desktop pairing」): the code the
// person's app shows, handed on as the service reads it, in either case and with or without its hyphen.
export default defineEventHandler(async (event): Promise<PairingApproved> => {
  const signed = await requireAdministrator(event);
  const body = await readBody<{ code?: unknown }>(event);
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  if (code === "") throw fail(400, wording("join.error.code_empty"));

  try {
    return await approveUserPairing(String(getRouterParam(event, "user") ?? ""), code, callerOf(signed));
  } catch (error) {
    throw pairingFailure(error);
  }
});
