import { approvePairing } from "../../../../utils/account-service";
import { watchDesktopMachines } from "../../../../utils/desktop-machines";
import { pairingFailure } from "../../../../utils/pairings";

import type { PairingApproved } from "@web/server-client";

// The desktop app's pairing approved for the account signed in on it (docs/web.md, 「The desktop app's window」): the
// app hands its code to the console once it learns who is signed in and holds no credential of that account, and the
// console approves it with no step of the person's. The PC is then watched until it is set as the account's node.
export default defineEventHandler(async (event): Promise<PairingApproved> => {
  const key = ownerKeyOf(await signedInUser(event)) ?? "";

  try {
    const approved = await approvePairing(String(getRouterParam(event, "code") ?? ""), key);

    watchDesktopMachines();

    return approved;
  } catch (error) {
    throw pairingFailure(error);
  }
});
